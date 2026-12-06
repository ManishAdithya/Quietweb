import { AbsoluteFill, Composition } from 'remotion';
import { TransitionSeries, linearTiming, springTiming, type TransitionPresentation } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import { Block, Brand, Dashboard, Hook, Leak, Outro, Popup, Promises, Score } from './Scenes';
import { useFonts } from './theme';

const SCENES = [
  { C: Hook, d: 165 },
  { C: Leak, d: 240 },
  { C: Brand, d: 135 },
  { C: Block, d: 210 },
  { C: Popup, d: 330 },
  { C: Score, d: 165 },
  { C: Dashboard, d: 360 },
  { C: Promises, d: 165 },
  { C: Outro, d: 210 },
];

const T = 16;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TRANSITIONS: TransitionPresentation<any>[] = [
  fade(),
  fade(),
  fade(),
  slide({ direction: 'from-right' }),
  wipe({ direction: 'from-left' }),
  slide({ direction: 'from-bottom' }),
  fade(),
  fade(),
];

export const DURATION = SCENES.reduce((s, x) => s + x.d, 0) - TRANSITIONS.length * T;

function Demo() {
  useFonts();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <TransitionSeries>
        {SCENES.flatMap(({ C, d }, i) => {
          const out = [
            <TransitionSeries.Sequence key={`s${i}`} durationInFrames={d}>
              <C />
            </TransitionSeries.Sequence>,
          ];
          if (i < TRANSITIONS.length) {
            out.push(<TransitionSeries.Transition key={`t${i}`} presentation={TRANSITIONS[i]!} timing={i === 3 || i === 5 ? springTiming({ config: { damping: 200 }, durationInFrames: T }) : linearTiming({ durationInFrames: T })} />);
          }
          return out;
        })}
      </TransitionSeries>
    </AbsoluteFill>
  );
}

export function Root() {
  return <Composition id="QuietWebDemo" component={Demo} durationInFrames={DURATION} fps={30} width={1920} height={1080} />;
}
