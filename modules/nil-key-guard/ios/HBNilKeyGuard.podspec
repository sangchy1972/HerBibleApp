Pod::Spec.new do |s|
  s.name           = 'HBNilKeyGuard'
  s.version        = '1.0.0'
  s.summary        = 'A nil dictionary key from any SDK becomes a Crashlytics non-fatal instead of a crash'
  s.description    = 'Installs at image load (+load) and guards the mutable NSDictionary setters against a nil key.'
  s.author         = 'Everland Apps'
  s.homepage       = 'https://everlandapps.com'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.requires_arc   = true
  s.source_files   = '*.{h,m}'
end
