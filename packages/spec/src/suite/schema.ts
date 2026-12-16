// SPDX-License-Identifier: EPL-2.0
//
// The Zod schema of the suite metamodel (./types.ts).
import { z } from 'zod';
import { parseWith, runSpecSchema } from '../runspec/schema';
import {
  BUNDLE_SCHEMA_VERSION,
  CODED_MODEL_SCHEMA_VERSION,
  SUITE_SCHEMA_VERSION,
  type Bundle,
  type CodedEntry,
  type CodedModelFile,
  type Implementation,
  type MscapeEntry,
  type ProvenanceText,
  type Publication,
  type Suite,
} from './types';

/** A path inside the suite's folder: no leading slash, no `..`. */
const file = (extension: string) =>
  z
    .string()
    .regex(
      new RegExp(`^(?!/)(?!.*(^|/)\\.\\.(/|$))[^#]+\\${extension}$`),
      `A file of the suite's folder ending in ${extension}, such as Name${extension}`,
    );
const moduleRef = z
  .string()
  .regex(
    /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[^#]+\.ts#[A-Za-z_$][A-Za-z0-9_$]*$/,
    "A TypeScript module of the suite's folder and the name it exports, such as models.ts#life",
  );

const url = z.url({ protocol: /^https?$/ });

const publication: z.ZodType<Publication> = z.strictObject({
  citation: z.string().min(1),
  role: z.enum(['defines', 'earlierVersion', 'background', 'reprint']),
  doi: z
    .string()
    .regex(/^10\.\d{4,9}\/\S+$/, 'A DOI without its prefix, such as 10.1073/pnas.092080199')
    .optional(),
  url: url.optional(),
});

const implementation: z.ZodType<Implementation> = z.strictObject({
  platform: z.string().min(1),
  by: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  url: url.optional(),
  copyright: z.string().min(1).optional(),
});

const provenance: z.ZodType<ProvenanceText> = z.strictObject({
  authors: z.string().optional(),
  references: z.array(publication).min(1).optional(),
  lineage: z.array(implementation).min(1).optional(),
  note: z.string().optional(),
});

const entryShape = {
  tags: z.array(z.string()).optional(),
  provenance: provenance.optional(),
};

const mscapeEntry: z.ZodType<MscapeEntry> = z.strictObject({
  ...entryShape,
  file: file('.mscape.json'),
  mview: file('.mview.json').optional(),
  runSpecs: z.array(z.union([file('.run.json'), runSpecSchema])).optional(),
  runSpec: z.union([file('.run.json'), runSpecSchema]).optional(),
});

const codedEntry: z.ZodType<CodedEntry> = z.strictObject({
  ...entryShape,
  file: file('.coded.json'),
  module: moduleRef,
});

export const suiteSchema: z.ZodType<Suite> = z.strictObject({
  schemaVersion: z.literal(SUITE_SCHEMA_VERSION),
  id: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'A suite ID is lower case, words joined by dashes'),
  name: z.string().min(1),
  description: z.string().min(1),
  organization: z.string().min(1),
  collection: z.string().min(1),
  license: z.string().min(1),
  copyright: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
  path: z.enum(['tutorial', 'book']).optional(),
  provenance: provenance.optional(),
  mview: file('.mview.json').optional(),
  models: z.array(z.union([mscapeEntry, codedEntry])).min(1, 'A suite has at least one model'),
});

/** Validates the structure of a suite file, throwing a `ModelFormatError` that lists every problem. */
export const parseSuite = (input: unknown): Suite => parseWith(suiteSchema, input);

const id = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lower case with dashes, such as introductory');

/** The Zod schema of a bundle file. */
export const bundleSchema: z.ZodType<Bundle> = z.strictObject({
  schemaVersion: z.literal(BUNDLE_SCHEMA_VERSION),
  id,
  name: z.string().min(1),
  description: z.string().optional(),
  models: z.array(z.strictObject({ suite: id, model: z.string().min(1) })).min(1),
});

/** Validates the structure of a bundle file, throwing a `ModelFormatError` that lists every problem. */
export const parseBundle = (input: unknown): Bundle => parseWith(bundleSchema, input);

/** The Zod schema of a coded model's file. */
export const codedModelSchema: z.ZodType<CodedModelFile> = z.strictObject({
  schemaVersion: z.literal(CODED_MODEL_SCHEMA_VERSION),
  id: z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, 'An ID is the name the module exports'),
  label: z.string().min(1),
  description: z.string().min(1).optional(),
});

/** Validates the structure of a coded model's file, throwing a `ModelFormatError` that lists every problem. */
export const parseCodedModel = (input: unknown): CodedModelFile =>
  parseWith(codedModelSchema, input);
