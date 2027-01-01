// On-device helpers for the add-clothes flow (spec §4.3, §9.2):
//  - liftSubject: Apple Vision foreground mask → a transparent PNG "sticker",
//    cropped to the garment. iOS 17+; returns nil elsewhere so the app falls back.
//  - samplePixels: opaque pixels for colour clustering, plus a blur score and
//    mean lightness for the quality gate. Heavy work runs off the JS thread.
import ExpoModulesCore
import UIKit
import Vision
import CoreImage

public class ClosetVisionModule: Module {
  private let ciContext = CIContext(options: [.useSoftwareRenderer: false])

  public func definition() -> ModuleDefinition {
    Name("ClosetVision")

    AsyncFunction("liftSubject") { (uri: String) -> [String: Any]? in
      guard let image = Self.loadImage(uri, maxSide: 1280), let cg = image.cgImage else { return nil }
      guard #available(iOS 17.0, *) else { return nil }
      let request = VNGenerateForegroundInstanceMaskRequest()
      let handler = VNImageRequestHandler(cgImage: cg, options: [:])
      try handler.perform([request])
      guard let result = request.results?.first, !result.allInstances.isEmpty else { return nil }
      let instances = result.allInstances
      let buffer = try result.generateMaskedImage(ofInstances: instances, from: handler, croppedToInstancesExtent: true)
      let ci = CIImage(cvPixelBuffer: buffer)
      guard let out = self.ciContext.createCGImage(ci, from: ci.extent) else { return nil }
      let sticker = UIImage(cgImage: out)
      guard let png = sticker.pngData() else { return nil }
      let url = try Self.outputURL(ext: "png")
      try png.write(to: url)
      let coverage = Double(out.width * out.height) / Double(cg.width * cg.height)
      return [
        "uri": url.absoluteString,
        "width": out.width,
        "height": out.height,
        "coverage": coverage,
        "instances": instances.count,
      ]
    }

    AsyncFunction("classifyImage") { (uri: String) -> [[String: Any]] in
      guard let image = Self.loadImage(uri, maxSide: 1280), let cg = image.cgImage else { return [] }
      let request = VNClassifyImageRequest()
      let handler = VNImageRequestHandler(cgImage: cg, options: [:])
      try handler.perform([request])
      return (request.results ?? []).prefix(20).map { observation in
        ["label": observation.identifier, "confidence": Double(observation.confidence)]
      }
    }

    AsyncFunction("samplePixels") { (uri: String, maxSamples: Int) -> [String: Any] in
      guard let image = Self.loadImage(uri, maxSide: 256), let cg = image.cgImage else {
        throw Exception(name: "LoadFailed", description: "Could not read \(uri)")
      }
      let w = cg.width
      let h = cg.height
      var data = [UInt8](repeating: 0, count: w * h * 4)
      let space = CGColorSpaceCreateDeviceRGB()
      guard let ctx = CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
        throw Exception(name: "ContextFailed", description: "Could not create bitmap context")
      }
      ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))

      // Opaque pixels only (cut-outs have transparent backgrounds), strided down to maxSamples.
      var opaque = 0
      for i in stride(from: 3, to: data.count, by: 4) where data[i] > 230 { opaque += 1 }
      let step = max(1, opaque / max(1, maxSamples))
      var pixels: [Int] = []
      pixels.reserveCapacity(min(opaque, maxSamples) * 3)
      var seen = 0
      var gray = [Double](repeating: 0, count: w * h)
      var lightSum = 0.0
      // Border ring (outer 6%) estimates the background when there is no mask.
      var border: [Int] = []
      let bw = max(2, Int(Double(min(w, h)) * 0.06))
      for p in 0..<(w * h) {
        let r = Double(data[p * 4]), g = Double(data[p * 4 + 1]), b = Double(data[p * 4 + 2])
        let a = data[p * 4 + 3]
        gray[p] = 0.299 * r + 0.587 * g + 0.114 * b
        if a > 230 {
          lightSum += gray[p]
          if seen % step == 0 { pixels.append(Int(r)); pixels.append(Int(g)); pixels.append(Int(b)) }
          seen += 1
          let x = p % w, y = p / w
          if (x < bw || y < bw || x >= w - bw || y >= h - bw) && p % 3 == 0 {
            border.append(Int(r)); border.append(Int(g)); border.append(Int(b))
          }
        }
      }
      // Variance of the Laplacian: a cheap blur score (§9.2 step 0).
      var sum = 0.0, sumSq = 0.0, n = 0.0
      if w > 2 && h > 2 {
        for y in 1..<(h - 1) {
          for x in 1..<(w - 1) {
            let c = y * w + x
            let lap = gray[c - 1] + gray[c + 1] + gray[c - w] + gray[c + w] - 4 * gray[c]
            sum += lap; sumSq += lap * lap; n += 1
          }
        }
      }
      let mean = n > 0 ? sum / n : 0
      let variance = n > 0 ? sumSq / n - mean * mean : 0
      return [
        "pixels": pixels,
        "border": border,
        "opaqueShare": Double(opaque) / Double(w * h),
        "sharpness": variance,
        "brightness": opaque > 0 ? lightSum / Double(opaque) / 255.0 : 0,
      ]
    }
  }

  /// Loads a file:// or plain path, applies EXIF orientation, downsizes to maxSide.
  private static func loadImage(_ uri: String, maxSide: CGFloat) -> UIImage? {
    let path = uri.hasPrefix("file://") ? (URL(string: uri)?.path ?? uri) : uri
    guard let raw = UIImage(contentsOfFile: path) else { return nil }
    let scale = min(1, maxSide / max(raw.size.width, raw.size.height))
    let size = CGSize(width: floor(raw.size.width * scale), height: floor(raw.size.height * scale))
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      raw.draw(in: CGRect(origin: .zero, size: size))
    }
  }

  private static func outputURL(ext: String) throws -> URL {
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let dir = docs.appendingPathComponent("closet", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent("\(UUID().uuidString).\(ext)")
  }
}
