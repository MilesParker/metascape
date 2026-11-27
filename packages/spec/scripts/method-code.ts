// SPDX-License-Identifier: EPL-2.0
//
// What a save of model files means for the code of a suite's methods
// (docs/methods.md, "Typed attributes"), worked out before anything is written:
//
// - the suite's types file (`types.generated.ts`) is made again from the models
//   as they will be saved, and a save that makes it impossible is refused;
// - the renames the editor made (`CodeRename`) are made in the code, by the
//   TypeScript language service, so that a property of a generated interface,
//   an interface, or the export that implements a method act is renamed where
//   the code uses it, and nowhere else (never by a search of the text).
//
// The result is every file to write, models and code together, so that the
// dev save endpoint writes all of them or none.
/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { methodTypeName, type CodeRename } from '../src/suite/method-types';
import { generate, methodSuites, type MethodSuite } from './method-types';

/** A file to write: its path from the repo's root, and its text. */
export interface PlannedFile {
  readonly path: string;
  readonly text: string;
}

/** A save that cannot be made, with the reason to give. */
export class MethodSaveRefused extends Error {
  override readonly name = 'MethodSaveRefused';
}

/** The code of a suite's methods folder: its files by path from the repo's root. */
function methodFiles(root: string, suite: MethodSuite): Map<string, string> {
  const folder = suite.file.slice(0, suite.file.lastIndexOf('/'));
  const found = new Map<string, string>();
  for (const name of readdirSync(join(root, folder)).sort()) {
    if (name.endsWith('.ts'))
      found.set(`${folder}/${name}`, readFileSync(join(root, folder, name), 'utf8'));
  }
  return found;
}

/** A language service over the methods folder's files as given, and the rest of the project as it is on disk. */
function serviceOver(root: string, files: Map<string, string>) {
  const configPath = join(root, 'models/tsconfig.json');
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const options = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    join(root, 'models'),
  ).options;
  const absolute = (path: string) => join(root, path);
  const byAbsolute = new Map([...files.keys()].map((path) => [absolute(path), path]));
  const versions = new Map<string, number>();
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...byAbsolute.keys()],
    getScriptVersion: (name) => String(versions.get(name) ?? 0),
    getScriptSnapshot: (name) => {
      const path = byAbsolute.get(name);
      const text = path !== undefined ? files.get(path) : ts.sys.readFile(name);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => root,
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: (name) => byAbsolute.has(name) || ts.sys.fileExists(name),
    readFile: (name) => {
      const path = byAbsolute.get(name);
      return path !== undefined ? files.get(path) : ts.sys.readFile(name);
    },
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  const service = ts.createLanguageService(host, ts.createDocumentRegistry());
  return {
    service,
    absolute,
    /** Gives a file new text. */
    set(path: string, text: string) {
      files.set(path, text);
      const name = absolute(path);
      versions.set(name, (versions.get(name) ?? 0) + 1);
    },
    /** The errors of the methods folder's files, as text. */
    errors(): string[] {
      const found: string[] = [];
      for (const path of files.keys()) {
        for (const d of [
          ...service.getSyntacticDiagnostics(absolute(path)),
          ...service.getSemanticDiagnostics(absolute(path)),
        ]) {
          if (d.category !== ts.DiagnosticCategory.Error) continue;
          const at =
            d.file && d.start !== undefined
              ? `${path}:${d.file.getLineAndCharacterOfPosition(d.start).line + 1}: `
              : `${path}: `;
          found.push(`${at}${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
        }
      }
      return found;
    },
  };
}

/** Where a name is declared in a file: its identifier, for a rename. */
function declaration(
  source: ts.SourceFile,
  find: (node: ts.Node) => ts.Identifier | undefined,
): ts.Identifier | undefined {
  let found: ts.Identifier | undefined;
  const visit = (node: ts.Node) => {
    found ??= find(node);
    if (!found) ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The identifier of a property of a generated interface. */
function propertyOf(source: ts.SourceFile, type: string, property: string) {
  return declaration(source, (node) => {
    if (!ts.isInterfaceDeclaration(node) || node.name.text !== type) return undefined;
    for (const member of node.members)
      if (
        ts.isPropertySignature(member) &&
        ts.isIdentifier(member.name) &&
        member.name.text === property
      )
        return member.name;
    return undefined;
  });
}

/** Renames, with the locations the language service finds for the identifier. Gives the files changed. */
function renameAt(
  tool: ReturnType<typeof serviceOver>,
  files: Map<string, string>,
  path: string,
  identifier: ts.Identifier,
  to: string,
): number {
  const locations =
    tool.service.findRenameLocations(tool.absolute(path), identifier.getStart(), false, false, {
      providePrefixAndSuffixTextForRename: true,
    }) ?? [];
  const inFolder = new Map([...files.keys()].map((name) => [tool.absolute(name), name] as const));
  const byFile = new Map<string, ts.RenameLocation[]>();
  for (const location of locations) {
    const name = inFolder.get(location.fileName);
    // Only the suite's own methods folder is changed.
    if (name !== undefined) byFile.set(name, [...(byFile.get(name) ?? []), location]);
  }
  for (const [name, found] of byFile) {
    let text = files.get(name)!;
    for (const location of found.sort((a, b) => b.textSpan.start - a.textSpan.start)) {
      const { start, length } = location.textSpan;
      text = `${text.slice(0, start)}${location.prefixText ?? ''}${to}${location.suffixText ?? ''}${text.slice(start + length)}`;
    }
    tool.set(name, text);
  }
  return locations.length;
}

/** Makes one rename in the files of a methods folder (the types file among them). Gives where the code used the name, other than where it is declared. */
function makeRename(
  tool: ReturnType<typeof serviceOver>,
  files: Map<string, string>,
  typesPath: string,
  change: CodeRename,
): number {
  const program = () => tool.service.getProgram()!;
  if (change.kind === 'attribute' || change.kind === 'type') {
    const source = program().getSourceFile(tool.absolute(typesPath));
    if (!source) return 0;
    const name = methodTypeName(change.kind === 'type' ? change.from : change.agent);
    const identifier =
      change.kind === 'type'
        ? declaration(source, (node) =>
            ts.isInterfaceDeclaration(node) && node.name.text === name ? node.name : undefined,
          )
        : propertyOf(source, name, change.from);
    if (!identifier) return 0;
    const to = change.kind === 'type' ? methodTypeName(change.to) : change.to;
    return renameAt(tool, files, typesPath, identifier, to) - 1;
  }
  // The export that implements a method act.
  for (const path of files.keys()) {
    if (path === typesPath) continue;
    const source = program().getSourceFile(tool.absolute(path));
    if (!source) continue;
    const identifier = declaration(source, (node) => {
      if (!ts.isVariableStatement(node)) return undefined;
      if (!node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword))
        return undefined;
      for (const declared of node.declarationList.declarations)
        if (ts.isIdentifier(declared.name) && declared.name.text === change.from)
          return declared.name;
      return undefined;
    });
    if (identifier) return renameAt(tool, files, path, identifier, change.to) - 1;
  }
  return 0;
}

/**
 * Works out every file a save writes for the suites with methods it touches:
 * each suite's types file made again from the models as saved, and the code of
 * its methods with the renames made. Throws {@link MethodSaveRefused} with the
 * reason where the models cannot have types, where the code would not follow a
 * rename, or where it would not type check after it. Nothing is written.
 *
 * @param saved the model files about to be written, by path from the repo's root
 */
export function planMethodFiles(
  root: string,
  saved: readonly PlannedFile[],
  codeRenames: readonly CodeRename[] = [],
): PlannedFile[] {
  const text = new Map(saved.map((file) => [file.path, file.text]));
  const planned: PlannedFile[] = [];
  for (const suite of methodSuites(root)) {
    if (![...text.keys()].some((path) => path.startsWith(`${suite.folder}/`))) continue;
    let types: string;
    try {
      types = generate(suite, root, text);
    } catch (error) {
      throw new MethodSaveRefused(
        `The models would have no types for the suite's methods: ${(error as Error).message}`,
      );
    }
    const files = methodFiles(root, suite);
    const before = new Map(files);
    if (codeRenames.length > 0) {
      const tool = serviceOver(root, files);
      const already = tool.errors();
      // The renames are made in order, each in the code as the one before left it.
      const used = codeRenames.map((change) => makeRename(tool, files, suite.file, change));
      files.set(suite.file, types);
      tool.set(suite.file, types);
      const errors = tool.errors();
      if (already.length === 0 && errors.length > 0)
        throw new MethodSaveRefused(
          `The code of the suite's methods would not type check after the rename: ${errors[0]}`,
        );
      codeRenames.forEach((change, i) => {
        if (change.kind !== 'attribute' || used[i] === 0) return;
        const kept = new RegExp(`interface ${methodTypeName(change.agent)} \\{[^]*?^\\}`, 'm').exec(
          types,
        )?.[0];
        if (kept && new RegExp(`^  (?:readonly )?${change.from}: `, 'm').test(kept))
          throw new MethodSaveRefused(
            `The code of the suite's methods uses ${change.to}, but a model of the suite still has ${change.from}, which the rename does not reach. Rename it there too.`,
          );
      });
    } else {
      files.set(suite.file, types);
    }
    for (const [path, content] of files)
      if (content !== before.get(path) || !existsSync(join(root, path)))
        planned.push({ path, text: content });
  }
  return planned;
}
