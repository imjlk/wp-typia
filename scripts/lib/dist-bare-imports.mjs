import fs from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";

/**
 * Manifest fields whose packages are installed for consumers of a published
 * package. `devDependencies` are intentionally excluded: strict installers
 * (pnpm, Bun isolated installs, Yarn PnP) never expose them to a dependent.
 */
export const RUNTIME_DEPENDENCY_FIELDS = Object.freeze([
	"dependencies",
	"optionalDependencies",
	"peerDependencies",
]);

/**
 * Bun's `builtinModules` also lists modules Node.js does not provide. The
 * guard runs under Bun but the CLI ships for Node, so these must stay
 * declared npm dependencies (or be reported) instead of passing as builtins.
 */
const BUN_ONLY_BUILTINS = new Set(["bun", "undici", "ws"]);
const NODE_BUILTINS = new Set(
	builtinModules.filter(
		(name) => !name.startsWith("bun:") && !BUN_ONLY_BUILTINS.has(name),
	),
);

/**
 * Map an import specifier to the npm package that owns it, or `null` when the
 * specifier is relative, absolute, a URL, or a Node.js builtin.
 *
 * @param {string} specifier
 * @returns {string | null}
 */
export function toBarePackageName(specifier) {
	if (
		specifier.length === 0 ||
		specifier.startsWith(".") ||
		specifier.startsWith("/") ||
		specifier.startsWith("#") ||
		/^[a-z][a-z0-9+.-]*:/i.test(specifier)
	) {
		// Relative/absolute paths, package-internal `#imports`, and URL-like
		// specifiers (`node:`, `file:`, `data:`, `bun:` ...) never resolve
		// through a dependency declaration. `bun:` is reported separately.
		return null;
	}

	const segments = specifier.split("/");
	const packageName = specifier.startsWith("@")
		? segments.slice(0, 2).join("/")
		: segments[0];

	return NODE_BUILTINS.has(packageName) ? null : packageName;
}

/**
 * Collect the static, dynamic, and `require()` specifiers in one JavaScript
 * module. Uses Bun's transpiler so code embedded in string or template
 * literals (for example scaffold templates) is never mistaken for an import.
 *
 * @param {string} source
 * @returns {string[]}
 */
export function collectImportSpecifiers(source) {
	const bun = globalThis.Bun;
	if (bun === undefined) {
		throw new Error("collectImportSpecifiers requires the Bun runtime.");
	}

	const transpiler = new bun.Transpiler({ loader: "js" });
	return [...new Set(transpiler.scanImports(source).map((entry) => entry.path))];
}

function listJavaScriptFiles(directory) {
	const files = [];
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			files.push(...listJavaScriptFiles(entryPath));
		} else if (/\.(?:c|m)?js$/.test(entry.name)) {
			files.push(entryPath);
		}
	}

	return files.sort();
}

/**
 * Find bare imports in a package's built output that the package manifest
 * does not declare as a runtime dependency.
 *
 * @param {string} packageRoot
 * @param {{ distDir?: string }} [options]
 * @returns {{ packageName: string, file: string, specifier: string }[]}
 */
export function findUndeclaredDistImports(packageRoot, { distDir = "dist" } = {}) {
	const manifest = JSON.parse(
		fs.readFileSync(path.join(packageRoot, "package.json"), "utf8"),
	);
	const declared = new Set([manifest.name]);
	for (const field of RUNTIME_DEPENDENCY_FIELDS) {
		for (const dependencyName of Object.keys(manifest[field] ?? {})) {
			declared.add(dependencyName);
		}
	}

	const distRoot = path.join(packageRoot, distDir);
	if (!fs.existsSync(distRoot)) {
		throw new Error(`Cannot check built imports: missing ${distRoot}`);
	}

	const violations = [];
	for (const filePath of listJavaScriptFiles(distRoot)) {
		const file = path.relative(packageRoot, filePath).split(path.sep).join("/");
		for (const specifier of collectImportSpecifiers(fs.readFileSync(filePath, "utf8"))) {
			if (specifier.startsWith("bun:")) {
				violations.push({ file, packageName: specifier, specifier });
				continue;
			}

			const packageName = toBarePackageName(specifier);
			if (packageName && !declared.has(packageName)) {
				violations.push({ file, packageName, specifier });
			}
		}
	}

	return violations;
}

/**
 * Throw when a package's built output imports a package its manifest does not
 * declare. Hoisted npm installs can hide this; strict installers cannot.
 *
 * @param {string} packageRoot
 * @param {{ distDir?: string }} [options]
 */
export function assertDistImportsDeclared(packageRoot, options) {
	const violations = findUndeclaredDistImports(packageRoot, options);
	if (violations.length === 0) {
		return;
	}

	const lines = violations.map(
		({ file, packageName, specifier }) =>
			`  - ${file} imports "${specifier}" (package "${packageName}")`,
	);
	throw new Error(
		[
			`${path.join(packageRoot, "package.json")} does not declare every package its built output imports:`,
			...lines,
			"Declare each package under dependencies/peerDependencies, or bundle it intentionally.",
		].join("\n"),
	);
}
