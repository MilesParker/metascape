// SPDX-License-Identifier: EPL-2.0
//
// The hand-written implementations of the examples' method acts, by example name.
import type { MethodImplementations } from '@metascape/spec';
import { methods as stupidModel5 } from './stupid-model/StupidModel5.methods';

export const exampleMethods: Readonly<Record<string, MethodImplementations>> = {
  StupidModel5: stupidModel5,
};
