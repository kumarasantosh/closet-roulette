Pod::Spec.new do |s|
  s.name           = 'ClosetVision'
  s.version        = '1.0.0'
  s.summary        = 'On-device garment cut-outs and pixel sampling for Closet Roulette'
  s.description    = 'Subject lifting with Apple Vision, plus colour and quality sampling.'
  s.author         = ''
  s.homepage       = 'https://example.invalid/closet-vision'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
