import type { Letter } from './alphabet';
import { isValidAnswer } from './text';

/**
 * Decides whether an answer is acceptable. v1 only checks the first letter;
 * a dictionary-backed implementation can replace it later.
 */
export interface WordValidator {
  validate(text: string, letter: Letter): boolean;
}

export const firstLetterValidator: WordValidator = {
  validate: (text, letter) => isValidAnswer(text, letter),
};
