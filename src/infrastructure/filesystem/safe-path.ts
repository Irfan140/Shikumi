import { lstatSync, realpathSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { FilesystemError } from "../../errors/errors.js";

function isWithin(root: string, target: string): boolean {
  const pathFromRoot = relative(root, target);
  return (
    pathFromRoot === "" ||
    (pathFromRoot !== ".." &&
      !pathFromRoot.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromRoot))
  );
}

export function resolveSafePath(
  workspaceRoot: string,
  requested: string,
): string {
  const base = resolve(workspaceRoot);
  const target = resolve(join(base, requested));
  if (!isWithin(base, target)) {
    throw new FilesystemError(`Path escapes workspace: ${requested}`);
  }

  let realBase: string;
  try {
    realBase = realpathSync(base);
  } catch (error) {
    throw new FilesystemError(`Cannot resolve workspace path: ${base}`, error);
  }

  let ancestor = target;
  const missingParts: string[] = [];
  while (true) {
    try {
      lstatSync(ancestor);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new FilesystemError(`Cannot inspect path: ${ancestor}`, error);
      }
      const parent = dirname(ancestor);
      if (parent === ancestor) {
        throw new FilesystemError(`Cannot resolve path: ${target}`, error);
      }
      missingParts.push(basename(ancestor));
      ancestor = parent;
    }
  }

  let realAncestor: string;
  try {
    realAncestor = realpathSync(ancestor);
  } catch (error) {
    throw new FilesystemError(`Cannot resolve path: ${ancestor}`, error);
  }
  if (!isWithin(realBase, realAncestor)) {
    throw new FilesystemError(`Path escapes workspace: ${requested}`);
  }

  const safeTarget = resolve(realAncestor, ...missingParts.reverse());
  if (!isWithin(realBase, safeTarget)) {
    throw new FilesystemError(`Path escapes workspace: ${requested}`);
  }
  return safeTarget;
}
