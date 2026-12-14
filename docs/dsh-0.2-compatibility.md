# DSH host compatibility

This release supports DSH 0.3.0-rc.2 source Web and retains the existing DSH 0.2 peer ranges. The verified Core revision is c2cdf419bb3a33e21dccc0879a1072cc2f5e9ac1. The Remote service uses the active Host protocol even when another installed package carries an older copy. The plugin configuration opens from the native Plugins panel.

The installer removes official packages deleted by upstream. Environment export reads profile configuration after settings.yaml is imported; import preserves machine-local paths and writes the profile configuration without recreating settings.yaml.

Install the fixed commit reachable from the repository main branch through dsh plugin. The shared environment stores full commit ids; local source paths are not portable plugin pins.

The maintenance lockfile disables implicit peer installation and uses the current Cordis and schemastery versions. Git packages build without depending on the source checkout node_modules.

Legacy shared settings map onboarding and Jev to their current entry ids. The retired blue-theme selector is omitted; the installed blue foundation and ui-theme preference remain authoritative.
