---
npm/wp-typia: patch
---

Find the plugin ZIP of a project whose package name is scoped. `wp-scripts plugin-zip` writes `${name}.zip`, so a package named `@demo/banner` gets `@demo/banner.zip` inside an `@demo` folder. `wp-typia playground` and the MCP `package_zip` and `preview_url` tools looked for `banner.zip` in the project folder instead: `wp-typia playground` asked for `--plugin-zip`, which then refused the `@demo/banner.zip` path, and `package_zip` reported that the script had produced no ZIP. They now read `@demo/banner.zip`, and `--plugin-zip` and `pluginZip` accept that path. If it is missing, `banner.zip` in the project folder is still used. A linked `@demo` folder is refused, as a linked ZIP already was. The Blueprint bundle stays in the project folder, as `banner.<hash>.blueprint.zip`, so its printed command works where a reviewer saves it. Unscoped package names keep the same ZIP name.
