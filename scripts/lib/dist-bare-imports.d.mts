export interface UndeclaredDistImport {
  file: string;
  packageName: string;
  specifier: string;
}

export declare const RUNTIME_DEPENDENCY_FIELDS: readonly string[];

export declare function toBarePackageName(specifier: string): string | null;

export declare function collectImportSpecifiers(source: string): string[];

export declare function findUndeclaredDistImports(
  packageRoot: string,
  options?: { distDir?: string },
): UndeclaredDistImport[];

export declare function assertDistImportsDeclared(
  packageRoot: string,
  options?: { distDir?: string },
): void;
