import { ShapeTarget } from '@src/services/validation/shape-target';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';

/**
 * An item of the shape target tree: a document, or a focus node in it.
 */
export type ShapeTargetTreeElement = ShapeTargetFile | ShapeTarget;
