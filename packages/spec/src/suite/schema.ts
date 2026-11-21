// SPDX-License-Identifier: EPL-2.0
//
// The Zod schema of the suite metamodel (./types.ts).
import { z } from 'zod';
import { parseWith, runSpecSchema } from '../runspec/schema';
import {
  SUITE_SCHEMA_VERSION,
  type CodedEntry,
  type MscapeEntry,
  type ProvenanceText,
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

const provenance: z.ZodType<ProvenanceText> = z.strictObject({
  authors: z.string().optional(),
  citation: z.string().optional(),
  portedFrom: z.string().optional(),
  copyright: z.string().optional(),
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
  methods: moduleRef.optional(),
});

const codedEntry: z.ZodType<CodedEntry> = z.strictObject({
  ...entryShape,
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
  tags: z.array(z.string()).optional(),
  path: z.enum(['tutorial', 'book']).optional(),
  provenance: provenance.optional(),
  mview: file('.mview.json').optional(),
  models: z.array(z.union([mscapeEntry, codedEntry])).min(1, 'A suite has at least one model'),
});

/** Validates the structure of a suite file, throwing a `ModelFormatError` that lists every problem. */
export const parseSuite = (input: unknown): Suite => parseWith(suiteSchema, input);
