Pod::Spec.new do |s|
  s.name           = 'ExpoIosWidget'
  s.version        = '1.0.0'
  s.summary        = 'Shared App Group bridge for Her Bible iOS WidgetKit extension'
  s.description    = 'Writes the daily verse payload into App Group UserDefaults and reloads WidgetKit timelines.'
  s.author         = 'Everland Apps'
  s.homepage       = 'https://everlandapps.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'WidgetKit'

  s.source_files   = '**/*.{h,m,mm,swift,hpp,cpp}'
end
