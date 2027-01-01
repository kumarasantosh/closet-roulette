package expo.modules.closetvision

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabelerOptions
import com.google.mlkit.vision.labeling.ImageLabeling
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import kotlin.math.max
import kotlin.math.min

class ClosetVisionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ClosetVision")

    // Android keeps the original garment photo. The on-device labeler and
    // color/quality sampler still work without a background-removal service.
    AsyncFunction("liftSubject") { _: String -> null as Map<String, Any>? }

    AsyncFunction("classifyImage") { uri: String, promise: Promise ->
      try {
        val bitmap = loadBitmap(uri, 1280)
        val labeler = ImageLabeling.getClient(
          ImageLabelerOptions.Builder().setConfidenceThreshold(0.04f).build()
        )
        labeler.process(InputImage.fromBitmap(bitmap, 0))
          .addOnSuccessListener { labels ->
            val result = labels.sortedByDescending { it.confidence }.take(20).map {
              mapOf("label" to it.text, "confidence" to it.confidence.toDouble())
            }
            labeler.close()
            promise.resolve(result)
          }
          .addOnFailureListener { error ->
            labeler.close()
            promise.reject("ON_DEVICE_LABELING_FAILED", error.message ?: "Image labeling failed", error)
          }
      } catch (error: Exception) {
        promise.reject("ON_DEVICE_LABELING_FAILED", error.message ?: "Could not read image", error)
      }
    }

    AsyncFunction("samplePixels") { uri: String, maxSamples: Int ->
      val bitmap = loadBitmap(uri, 256)
      val width = bitmap.width
      val height = bitmap.height
      val argb = IntArray(width * height)
      bitmap.getPixels(argb, 0, width, 0, 0, width, height)
      val gray = DoubleArray(argb.size)
      var opaque = 0
      var brightnessSum = 0.0
      val borderWidth = max(2, (min(width, height) * 0.06).toInt())
      val pixels = ArrayList<Int>(maxSamples.coerceAtMost(2000) * 3)
      val border = ArrayList<Int>()

      for (index in argb.indices) {
        val color = argb[index]
        val red = Color.red(color)
        val green = Color.green(color)
        val blue = Color.blue(color)
        val alpha = Color.alpha(color)
        gray[index] = 0.299 * red + 0.587 * green + 0.114 * blue
        if (alpha > 230) {
          opaque++
          brightnessSum += gray[index]
          val x = index % width
          val y = index / width
          if ((x < borderWidth || y < borderWidth || x >= width - borderWidth || y >= height - borderWidth) && index % 3 == 0) {
            border.add(red); border.add(green); border.add(blue)
          }
        }
      }

      val stride = max(1, opaque / max(1, maxSamples))
      var seen = 0
      for (index in argb.indices) {
        val color = argb[index]
        if (Color.alpha(color) <= 230) continue
        if (seen % stride == 0) {
          pixels.add(Color.red(color)); pixels.add(Color.green(color)); pixels.add(Color.blue(color))
        }
        seen++
      }

      var sum = 0.0
      var sumSq = 0.0
      var count = 0
      if (width > 2 && height > 2) {
        for (y in 1 until height - 1) for (x in 1 until width - 1) {
          val center = y * width + x
          val laplacian = gray[center - 1] + gray[center + 1] + gray[center - width] + gray[center + width] - 4 * gray[center]
          sum += laplacian
          sumSq += laplacian * laplacian
          count++
        }
      }
      val mean = if (count > 0) sum / count else 0.0
      val sharpness = if (count > 0) sumSq / count - mean * mean else 0.0
      mapOf(
        "pixels" to pixels,
        "border" to border,
        "opaqueShare" to opaque.toDouble() / argb.size,
        "sharpness" to sharpness,
        "brightness" to if (opaque > 0) brightnessSum / opaque / 255.0 else 0.0
      )
    }
  }

  private fun loadBitmap(uriString: String, maxSide: Int): Bitmap {
    val uri = Uri.parse(uriString)
    val stream: InputStream = if (uri.scheme == "content") {
      appContext.reactContext?.contentResolver?.openInputStream(uri)
        ?: throw IllegalArgumentException("Could not open photo")
    } else {
      val path = uri.path ?: uriString
      File(path).inputStream()
    }
    val bitmap = stream.use { BitmapFactory.decodeStream(it) }
      ?: throw IllegalArgumentException("Could not decode photo")
    val scale = min(1.0, maxSide.toDouble() / max(bitmap.width, bitmap.height)).toFloat()
    if (scale >= 1f) return bitmap
    val width = max(1, (bitmap.width * scale).toInt())
    val height = max(1, (bitmap.height * scale).toInt())
    return Bitmap.createScaledBitmap(bitmap, width, height, true)
  }
}
