import { Schema, model, HydratedDocument } from 'mongoose';
import { IInnerTalk } from '../types';

export type InnerTalkDocument = HydratedDocument<IInnerTalk>;

const InnerTalkSchema = new Schema<IInnerTalk>(
  {
    mode: { type: String, enum: ['block', 'after-loss', 'pre-trade', 'pep-talk', 'free'], required: true },
    transcript: {
      type: [
        new Schema(
          {
            who: { type: String, enum: ['wiser', 'critic', 'me'], required: true },
            text: { type: String, required: true, maxlength: 1500 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    thought: { type: String, default: '', trim: true, maxlength: 1000 },
    reframe: { type: String, default: '', trim: true, maxlength: 1000 },
    nextAction: { type: String, default: '', trim: true, maxlength: 500 },
    moodBefore: { type: Number, min: 1, max: 5, default: null },
    moodAfter: { type: Number, min: 1, max: 5, default: null },
    beliefBefore: { type: Number, min: 0, max: 100, default: null },
    beliefAfter: { type: Number, min: 0, max: 100, default: null },
  },
  { timestamps: true }
);

export const InnerTalk = model<IInnerTalk>('InnerTalk', InnerTalkSchema);
