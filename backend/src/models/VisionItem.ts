import { Schema, model, HydratedDocument } from 'mongoose';
import { IVisionItem } from '../types';

export type VisionItemDocument = HydratedDocument<IVisionItem>;

const VisionItemSchema = new Schema<IVisionItem>(
  {
    type: { type: String, enum: ['quote', 'idea', 'belief', 'diagram'], required: true },
    title: { type: String, default: '', trim: true, maxlength: 140 },
    text: { type: String, default: '', trim: true, maxlength: 2000 },
    source: { type: String, default: '', trim: true, maxlength: 120 },
    obstacle: { type: String, default: '', trim: true, maxlength: 500 },
    plan: { type: String, default: '', trim: true, maxlength: 500 },
    steps: {
      type: [
        new Schema(
          { text: { type: String, required: true, maxlength: 200 }, done: { type: Boolean, default: false } },
          { _id: false }
        ),
      ],
      default: [],
    },
    // Diagram shapes are validated/sanitised in the route before they get here.
    shapes: { type: [Schema.Types.Mixed], default: [] },
    reframeOf: { type: String, default: '', trim: true, maxlength: 500 },
    color: { type: String, enum: ['paper', 'gold', 'sage', 'clay', 'slate', 'plum'], default: 'paper' },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const VisionItem = model<IVisionItem>('VisionItem', VisionItemSchema);
