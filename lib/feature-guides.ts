export type FeatureGuideId =
  | 'pace-calculator'
  | 'overload-warning'
  | 'coming-this-week'
  | 'start-early'
  | 'job-templates'
  | 'inline-step'
  | 'achievements-overview'
  | 'eye-comfort-themes';

export interface FeatureGuideEntry {
  id: FeatureGuideId;
  category: 'Backlog & Planning' | 'Efficiency' | 'Achievements' | 'Appearance';
  title: string;
  shortTip: string;
  whyItHelps: string;
  quickSteps: readonly string[];
}

export const FEATURE_GUIDES: readonly FeatureGuideEntry[] = [
  {
    id: 'pace-calculator',
    category: 'Backlog & Planning',
    title: 'Backlog Pace Calculator',
    shortTip:
      'Enter a target date or day count to see your real daily pace including future scheduled lessons.',
    whyItHelps:
      'Stops you from under-estimating your workload by counting both open jobs and lessons arriving before your deadline.',
    quickSteps: [
      'Pick a Finish Date or switch to "Use days".',
      'Leave "Include bonus jobs" off to focus on core work first.',
      'Open "View Plan" to see dated checkpoints before new lessons arrive.',
    ],
  },
  {
    id: 'overload-warning',
    category: 'Efficiency',
    title: 'Daily Study Cap & Overload Alert',
    shortTip:
      'Set your comfortable daily study hours. An amber warning appears when your required pace goes over it.',
    whyItHelps:
      'Catches burnout plans early so you can move your deadline out by a couple of days before falling behind.',
    quickSteps: [
      'Click the daily cap control inside the Pace Calculator.',
      'Choose a realistic limit (for example 3h, 4h, or 5h/day).',
      'If amber appears, extend your target date or trim optional tasks.',
    ],
  },
  {
    id: 'coming-this-week',
    category: 'Backlog & Planning',
    title: 'Coming This Week (Fri–Thu)',
    shortTip:
      'Previews upcoming scheduled lesson jobs for the current Friday–Thursday study week without cluttering your active list.',
    whyItHelps:
      'Gives you a calm heads-up on what is arriving soon while keeping your main Backlog focused on what is already due.',
    quickSteps: [
      'Configure weekly lesson auto-add rules in Calendar.',
      'Forecasted jobs appear here with a dashed Scheduled look.',
      'On the lesson date, they automatically move into Backlog without duplicates.',
    ],
  },
  {
    id: 'start-early',
    category: 'Efficiency',
    title: 'Start Early (Pull Upcoming Job)',
    shortTip:
      'Click "Start Early" on a forecasted lesson job to add it to Backlog ahead of time when you have a free evening.',
    whyItHelps:
      'Uses the exact same job ID as the scheduled lesson, so it will never duplicate when the lesson day actually arrives.',
    quickSteps: [
      'Spot an upcoming job inside Coming This Week.',
      'Click "Start Early" to create it right now in Backlog.',
      'Work on it normally—Calendar will skip recreating it on its scheduled day.',
    ],
  },
  {
    id: 'job-templates',
    category: 'Efficiency',
    title: 'Synced Subtask Templates',
    shortTip:
      'Save reusable step flows with per-step target minutes once, then apply them with "+ Use template…" across Study Plan, Backlog, and Calendar.',
    whyItHelps:
      'Eliminates retyping the same Watch + Notes + Questions steps and keeps your template times synced across all devices.',
    quickSteps: [
      'Create custom subtask sets with optional minutes under Study Plan -> Templates or Settings.',
      'Pick "+ Use template…" inside Backlog (Add or Edit), Calendar Auto-Add, or any Study Plan task.',
      'All step titles and target minutes copy over automatically.',
    ],
  },
  {
    id: 'inline-step',
    category: 'Efficiency',
    title: 'Inline "+ Step" on Backlog Rows',
    shortTip:
      'Add a quick checklist step straight from a Backlog job row without opening the right-hand details panel.',
    whyItHelps:
      'Keeps your flow fast when breaking a large lesson into bite-sized pieces while scanning your list.',
    quickSteps: [
      'Click the "+ Step" button on any Backlog job row.',
      'Type the subtask title and press Enter.',
      'It saves immediately and syncs if that job is already linked to Today.',
    ],
  },
  {
    id: 'achievements-overview',
    category: 'Achievements',
    title: 'New Study & Consistency Achievements',
    shortTip:
      '6 new milestones reward clearing Backlog, pacing consistently, automating lessons, friend check-ins, and focused marathons.',
    whyItHelps:
      'Turns boring habits like planning ahead and checking in with friends into visible, rewarding streaks.',
    quickSteps: [
      'Backlog Zero: finish every open non-bonus Backlog job.',
      'Pace Keeper & Zero-Skip Week: stay steady across full days and Fri–Thu weeks.',
      'Lesson Automator, Social Consistency & Deep Focus Marathon unlock automatically from your real data.',
    ],
  },
  {
    id: 'eye-comfort-themes',
    category: 'Appearance',
    title: 'Eye Comfort Color Themes',
    shortTip:
      '15 calibrated themes (10 soft dark + 5 matte daylight paper) designed to stop glare and pale, hard-to-read text.',
    whyItHelps:
      'Avoids harsh pure black/pure white contrast and neon saturation so long study sessions feel much easier on your eyes.',
    quickSteps: [
      'Open the color picker in the top bar.',
      'Try "Eye Comfort (Dark)" at night or the new matte paper Light themes in daylight.',
      'Combine with Larger or Crisp text settings if you want extra comfort.',
    ],
  },
] as const;

export function getFeatureGuide(id: FeatureGuideId): FeatureGuideEntry {
  return FEATURE_GUIDES.find((g) => g.id === id) ?? FEATURE_GUIDES[0];
}
