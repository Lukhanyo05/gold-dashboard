import type { InnerTalkLine, InnerTalkMode, RiskMentorReport } from '../../api/client';

export type Who = InnerTalkLine['who'];

export interface TalkCtx {
  streak: { type: 'Win' | 'Loss' | null; count: number };
  todayTrades: number;
  drawdown: number | null;
}

export type Vals = Record<string, string | number | null>;

export type StepInput =
  | { kind: 'text'; key: string; placeholder: string; optional?: boolean }
  | { kind: 'chips'; key: string; options: string[] }
  | { kind: 'mood'; key: 'moodBefore' | 'moodAfter' }
  | { kind: 'belief'; key: 'beliefBefore' | 'beliefAfter' }
  | { kind: 'continue'; label: string }
  | { kind: 'finish' };

export interface Step {
  lines: (ctx: TalkCtx, v: Vals) => { who: Who; text: string }[];
  input: StepInput;
}

export function ctxFrom(r: RiskMentorReport | null): TalkCtx {
  return {
    streak: r?.currentStreak ?? { type: null, count: 0 },
    todayTrades: r?.todayTrades ?? 0,
    drawdown: r?.drawdownFromPeakPct ?? null,
  };
}

// Language that suggests the person may be in danger. We stop the script and
// point to real help rather than carrying on with a reframing exercise.
const CRISIS_RE =
  /\b(kill myself|killing myself|end my life|end it all|suicid\w*|want to die|wanna die|better off dead|don'?t want to (be here|live|exist)|no reason to live|hurt myself|harm myself|self[- ]?harm|cut myself)\b/i;
export const isCrisisText = (t: string) => CRISIS_RE.test(t);

const q = (s: string) => `“${s.trim()}”`;

// Say it back in the user's own words, trimmed so long answers don't swamp a bubble.
const echo = (s: unknown) => {
  const t = String(s ?? '').trim();
  return t.length > 160 ? `${t.slice(0, 157)}…` : t;
};

function openers(mode: InnerTalkMode, ctx: TalkCtx): { who: Who; text: string }[] {
  const lossStreak = ctx.streak.type === 'Loss' && ctx.streak.count >= 2;
  const dd = ctx.drawdown !== null && ctx.drawdown >= 5;
  switch (mode) {
    case 'after-loss':
      return [
        { who: 'wiser', text: 'Hey. A loss just happened, and you came here instead of clicking straight back in. That already counts.' },
        ...(lossStreak
          ? [{ who: 'wiser' as Who, text: `Your journal shows ${ctx.streak.count} losses in a row. That is a fact. What it means is a separate question — and we’ll get to it.` }]
          : []),
        ...(dd
          ? [{ who: 'wiser' as Who, text: `You’re about ${ctx.drawdown!.toFixed(1)}% under your peak. Also a fact. Not a verdict.` }]
          : []),
        { who: 'wiser', text: 'Before anything else: how are you feeling right now?' },
      ];
    case 'pre-trade':
      return [
        { who: 'wiser', text: 'Pause. Before you place anything, let’s check in with the one taking the trade.' },
        ...(ctx.todayTrades > 0
          ? [{ who: 'wiser' as Who, text: `You’ve already taken ${ctx.todayTrades} trade${ctx.todayTrades === 1 ? '' : 's'} today. Worth knowing as you answer.` }]
          : []),
        { who: 'wiser', text: 'How are you feeling right now?' },
      ];
    case 'pep-talk':
      return [
        { who: 'wiser', text: 'Come here. Let’s build you up properly — with things that are true, not just nice.' },
        { who: 'wiser', text: 'How are you feeling right now?' },
      ];
    case 'free':
      return [
        { who: 'wiser', text: 'I’m listening. Say whatever is on your mind — no filter, nobody’s grading it.' },
      ];
    default:
      return [
        { who: 'wiser', text: 'Okay. Let’s sit with the block instead of pushing through it. You don’t have to fix it today — just look at it.' },
        { who: 'wiser', text: 'How are you feeling right now?' },
      ];
  }
}

const thoughtPrompt: Record<InnerTalkMode, string> = {
  block: 'What does the block say? Put the thought in one sentence, as it sounds in your head.',
  'after-loss': 'What is the voice saying about that loss? Write it exactly as it sounds — harsh is fine.',
  'pre-trade': 'What is pulling you toward this trade right now? Be honest — “revenge”, “boredom” and “FOMO” are allowed answers.',
  'pep-talk': 'What’s the doubt that keeps showing up before you perform? One sentence.',
  free: '',
};

function structured(mode: InnerTalkMode): Step[] {
  const steps: Step[] = [];

  steps.push({ lines: (c) => openers(mode, c), input: { kind: 'mood', key: 'moodBefore' } });

  if (mode === 'pre-trade') {
    steps.push({
      lines: () => [{ who: 'wiser', text: 'Three quick checks. Be straight with me. First: is this trade in your plan, exactly as written?' }],
      input: { kind: 'chips', key: 'inPlan', options: ['Yes, in the plan', 'Partly', 'No'] },
    });
    steps.push({
      lines: (_c, v) => [
        {
          who: 'wiser',
          text: v.inPlan === 'Yes, in the plan'
            ? 'Good. Second: if this one loses, can you take it without needing the next trade to fix it?'
            : 'Noted — I’m not judging that. Second: if this one loses, can you take it without needing the next trade to fix it?',
        },
      ],
      input: { kind: 'chips', key: 'canLose', options: ['Yes', 'Not sure', 'No'] },
    });
  }

  if (mode === 'pep-talk') {
    steps.push({
      lines: () => [{ who: 'wiser', text: 'Start with proof. What is one thing you did right in your trading or discipline recently — even something small?' }],
      input: { kind: 'text', key: 'proof', placeholder: 'e.g. I stuck to my stop on Tuesday…' },
    });
    steps.push({
      lines: (_c, v) => [
        { who: 'wiser', text: `${q(echo(v.proof))} — that happened. Nobody can take it back.` },
        { who: 'wiser', text: thoughtPrompt['pep-talk'] },
      ],
      input: { kind: 'text', key: 'thought', placeholder: 'The doubt, in one sentence…' },
    });
  } else {
    steps.push({
      lines: (_c, v) => {
        const hold: { who: Who; text: string }[] = [];
        if (mode === 'pre-trade' && (v.inPlan !== 'Yes, in the plan' || v.canLose === 'No' || v.canLose === 'Not sure')) {
          hold.push({
            who: 'wiser',
            text: 'One or more of those wasn’t a clear yes. That doesn’t forbid the trade — but it’s a good reason to wait ten minutes and look again.',
          });
        }
        hold.push({ who: 'wiser', text: thoughtPrompt[mode] });
        return hold;
      },
      input: { kind: 'text', key: 'thought', placeholder: 'In one sentence…' },
    });
  }

  steps.push({
    lines: (_c, v) => [
      { who: 'critic', text: `${q(echo(v.thought))}. Yeah. And I’m very sure about it.` },
      { who: 'wiser', text: 'I hear you. Sure sounds loud. But loud isn’t the same as true — so let’s measure it.' },
      { who: 'wiser', text: 'Right now, how much do you believe that thought?' },
    ],
    input: { kind: 'belief', key: 'beliefBefore' },
  });

  steps.push({
    lines: (_c, v) => [
      { who: 'wiser', text: `${v.beliefBefore}%. Thanks for being honest.` },
      { who: 'wiser', text: 'Now split fact from story. Facts are things a camera could record. What is one fact that doesn’t fit that thought?' },
    ],
    input: { kind: 'text', key: 'evidence', placeholder: 'A fact that doesn’t fit the story…' },
  });

  steps.push({
    lines: (_c, v) => [
      { who: 'critic', text: 'That’s one fact. It doesn’t change anything.' },
      { who: 'wiser', text: `It might not erase the thought, but it dents it: ${q(echo(v.evidence))}.` },
      { who: 'wiser', text: 'Now imagine a good friend, trading the way you do, comes to you with exactly that thought. What would you tell them?' },
    ],
    input: { kind: 'text', key: 'reframe', placeholder: 'What I’d say to a friend…' },
  });

  steps.push({
    lines: (_c, v) => [
      { who: 'wiser', text: `${q(echo(v.reframe))} — that’s worth keeping.` },
      { who: 'wiser', text: 'Read the original thought one more time. How much do you believe it now?' },
    ],
    input: { kind: 'belief', key: 'beliefAfter' },
  });

  steps.push({
    lines: (_c, v) => {
      const before = Number(v.beliefBefore ?? 0);
      const after = Number(v.beliefAfter ?? 0);
      const diff = before - after;
      return [
        {
          who: 'wiser',
          text:
            diff > 0
              ? `${before}% → ${after}%. You moved it ${diff} points just by looking at it. That’s the skill, and it gets faster.`
              : `${before}% → ${after}%. It didn’t budge today, and that’s okay — some beliefs take many looks. Naming it still takes some of its power.`,
        },
        { who: 'wiser', text: 'Last piece: a plan beats a pep talk. Finish this — “If I notice ___, then I will ___.”' },
      ];
    },
    input: { kind: 'text', key: 'nextAction', placeholder: 'If I notice … then I will …' },
  });

  steps.push({
    lines: (_c, v) => [
      { who: 'wiser', text: `Locked in: ${q(echo(v.nextAction))}` },
      { who: 'wiser', text: 'How are you feeling now?' },
    ],
    input: { kind: 'mood', key: 'moodAfter' },
  });

  steps.push({
    lines: (_c, v) => {
      const b = Number(v.moodBefore ?? 0);
      const a = Number(v.moodAfter ?? 0);
      return [
        {
          who: 'wiser',
          text:
            a > b
              ? 'Better than when we started. Keep that — and save the reframe so it’s waiting for you next time the voice shows up.'
              : 'Whatever you’re feeling is allowed. Save the reframe so it’s waiting for you next time.',
        },
      ];
    },
    input: { kind: 'finish' },
  });

  return steps;
}

export function stepsFor(mode: InnerTalkMode): Step[] {
  return mode === 'free' ? [] : structured(mode);
}

// ---- Free mode: reflective prompts, cycled. Not a conversation engine — just good questions. ----
const FREE_REPLIES: { who: Who; text: string }[][] = [
  [{ who: 'wiser', text: 'Thank you for saying that out loud. What part of it feels most true — and what part might be the fear talking?' }],
  [
    { who: 'critic', text: 'You always say this and nothing changes.' },
    { who: 'wiser', text: '“Always” is a big word. Name one time it went differently.' },
  ],
  [{ who: 'wiser', text: 'If this were a friend’s problem, what would you tell them to do next? Say it to yourself.' }],
  [{ who: 'wiser', text: 'What would the version of you who’s already through this say to you right now?' }],
  [{ who: 'wiser', text: 'What is one small thing in your control in the next hour? Not the whole mountain — one step.' }],
];

export const freeReply = (turn: number) => FREE_REPLIES[turn % FREE_REPLIES.length];

export const CRISIS_LINES: { who: Who; text: string }[] = [
  {
    who: 'wiser',
    text: 'I’m going to pause the exercise, because what you wrote sounds like it could be about more than trading — and you matter more than any account.',
  },
  {
    who: 'wiser',
    text: 'If you’re in South Africa, the SADAG Suicide Crisis Helpline is free and open 24 hours: 0800 567 567. From a mobile you can also call 112. If you’re somewhere else, please contact your local emergency number.',
  },
  {
    who: 'wiser',
    text: 'If you can, reach out to someone you trust right now and tell them how bad it has got. You don’t have to carry this alone.',
  },
];

export const MODE_INFO: { mode: InnerTalkMode; title: string; blurb: string }[] = [
  { mode: 'block', title: 'I’m stuck on a mental block', blurb: 'Name the thought holding you back and loosen it.' },
  { mode: 'after-loss', title: 'I just took a loss', blurb: 'Process it before the next trade does it for you.' },
  { mode: 'pre-trade', title: 'About to take a trade', blurb: 'A 60-second check that you’re trading, not reacting.' },
  { mode: 'pep-talk', title: 'I need a real pep talk', blurb: 'Confidence built from proof, not hype.' },
  { mode: 'free', title: 'Just let me talk', blurb: 'Open space, gentle questions back.' },
];
