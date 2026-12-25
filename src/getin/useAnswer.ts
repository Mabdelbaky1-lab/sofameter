// The question that is asked right now, and what is known about it so far.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Answer } from '../fit/solve.ts';
import { ask, STOPPED } from './ask.ts';
import type { Help, Question, Told } from './question.ts';

export interface Known {
  answer: Answer | null;
  /** From 0 to 1: until the answer is there, and then once more while help is looked for. */
  part: number;
  help: Help[];
  /** Undefined while something is still looked for; false when the time was up before everything had been tried. */
  finished?: boolean;
}
const NOTHING: Known = { answer: null, part: 0, help: [] };

const learn = (known: Known, told: Told): Known => {
  if ('answer' in told) return { ...known, answer: told.answer, part: 0 };
  if ('help' in told) return { ...known, help: [...known.help, told.help] };
  return { ...known, ...told };
};

/** Asks as soon as there is another question. The answer to the last one is gone at the same moment. */
export function useAnswer(question: Question | null): { known: Known; stop(): void; again(): void } {
  const [state, setState] = useState({ question, known: NOTHING }), [round, setRound] = useState(0), end = useRef(() => {});
  useEffect(() => {
    if (!question) return undefined;
    let known = NOTHING;
    const asked = ask(question, told => {
      known = learn(known, told);
      setState({ question, known });
    });
    end.current = asked.stop;
    return asked.stop;
  }, [question, round]);
  const stop = useCallback(() => {
    end.current();
    setState({ question, known: { ...NOTHING, answer: STOPPED, finished: false } });
  }, [question]);
  const again = useCallback(() => {
    setState({ question, known: NOTHING });
    setRound(last => last + 1);
  }, [question]);
  return { known: state.question === question ? state.known : NOTHING, stop, again };
}
