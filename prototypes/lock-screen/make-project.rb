# Rebuilds LockTest.xcodeproj from the files in this folder: gem install xcodeproj && ruby make-project.rb
# Only needed when a file is added or removed. It resets the signing team, so pick the team in Xcode again afterwards.
require 'xcodeproj'

Dir.chdir(__dir__)
project = Xcodeproj::Project.new('LockTest.xcodeproj')
app = project.new_target(:application, 'LockTest', :ios, '17.0')
card = project.new_target(:app_extension, 'LockTestCard', :ios, '17.0')

shared = project.new_group('Shared', 'Shared')
Dir['Shared/*.swift'].sort.each do |path|
  file = shared.new_file(File.basename(path))
  [app, card].each { |target| target.add_file_references([file]) }
end
app_group = project.new_group('App', 'App')
app.add_file_references([app_group.new_file('LockTestApp.swift')])
app.add_resources([app_group.new_file('Assets.xcassets')])
card_group = project.new_group('Card', 'Card')
card.add_file_references([card_group.new_file('LockCardWidget.swift')])
card_group.new_file('Info.plist')

# The gem links Foundation from one fixed SDK version, which breaks on other Xcodes. Swift links it by itself.
[app, card].each { |target| target.frameworks_build_phase.clear }
project.files.select { |file| file.path.to_s.end_with?('Foundation.framework') }.each(&:remove_from_project)
project.frameworks_group.remove_from_project

common = {
  'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1', 'CODE_SIGN_STYLE' => 'Automatic',
  'GENERATE_INFOPLIST_FILE' => 'YES', 'MARKETING_VERSION' => '1.0', 'CURRENT_PROJECT_VERSION' => '1',
  'PRODUCT_NAME' => '$(TARGET_NAME)'
}
app.build_configurations.each do |config|
  config.build_settings.merge!(common,
    'PRODUCT_BUNDLE_IDENTIFIER' => 'app.keddie.locktest',
    'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon',
    'INFOPLIST_KEY_CFBundleDisplayName' => 'Lock Test',
    'INFOPLIST_KEY_NSSupportsLiveActivities' => 'YES',
    'INFOPLIST_KEY_UILaunchScreen_Generation' => 'YES',
    'INFOPLIST_KEY_UISupportedInterfaceOrientations' => 'UIInterfaceOrientationPortrait',
    'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks'])
end
card.build_configurations.each do |config|
  config.build_settings.merge!(common,
    'PRODUCT_BUNDLE_IDENTIFIER' => 'app.keddie.locktest.card',
    'INFOPLIST_FILE' => 'Card/Info.plist',
    'INFOPLIST_KEY_CFBundleDisplayName' => 'Lock Test',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => ['$(inherited)', 'CARD_EXTENSION'],
    'APPLICATION_EXTENSION_API_ONLY' => 'YES',
    'SKIP_INSTALL' => 'YES',
    'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks'])
end

app.add_dependency(card)
embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(card.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, nil, launch_target: true) # without launch_target, Run only builds
scheme.launch_action.build_configuration = 'Release' # the speed of the buttons is part of the test
scheme.save_as(project.path, 'LockTest', true)
