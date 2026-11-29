export interface GeneratedPackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  overrides?: Record<string, string | Record<string, unknown>>;
  packageManager?: unknown;
  pnpm?: { overrides?: Record<string, string>; [key: string]: unknown };
  resolutions?: Record<string, string>;
  scripts?: Record<string, string>;
  wpTypia?: {
    projectType?: string;
    templatePackage?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}
