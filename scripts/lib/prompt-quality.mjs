/**
 * Measuring whether a prompt is any good, so "amazing prompts" is a bar rather than an
 * aspiration. A generator with no gate produces volume; this is what stops that.
 *
 * Two measures, both counted per numbered instruction rather than over the whole text, so
 * a long preamble cannot carry a prompt full of vague steps.
 *
 *   failure   — does the instruction name what goes wrong? The difference between
 *               "write a clear brief" and "name the decision the brief has to unblock,
 *               or it gets read once and changes nothing".
 *   because   — does it say why, or what happens next? An instruction that states a
 *               consequence can be checked; one that states a preference cannot.
 *
 * Measured this way on 1,076 prompts across the 123 Superhuman packs, the whole corpus
 * scored 0.19 and 0.10 at about 60 characters a step. The 82 written here scored 0.58 and
 * 0.66 at 174. Those numbers are why the floors below are where they are.
 */

/** Words that name a failure mode rather than describe a desired state. */
const FAILURE =
  /\b(fail|fails|failing|wrong|breaks?|broken|mistake|avoid|instead of|rather than|not\b|never\b|don't|do not|stop|risk|bites?|trap|pitfall|miss(?:es|ed|ing)?|vague|generic|obvious|hand[- ]wav|guess(?:es|ed|ing)?|assum(?:e|es|ed|ption)|overlook|ignore[sd]?|skip(?:s|ped)?|bland|filler|padding|waffle)\b/i;

/** Clauses that state a consequence or a reason, not a preference. */
const BECAUSE =
  /(\bbecause\b|\bso that\b|\bso\b (?:it|they|you|the)|\botherwise\b|\bor it\b|\bor they\b|\bor you\b|\bwhich means\b|\bthat way\b|\bleads? to\b|\bresults? in\b|\bends? up\b|—\s*(?:it|they|you|that)\b)/i;

/** Lines that read as an instruction: numbered, bulleted, or an imperative heading. */
export function instructionsIn(text) {
  return String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^(\d+[.)]\s+|[-*•]\s+|#{1,6}\s+\d)/.test(line))
    .map((line) => line.replace(/^(\d+[.)]\s+|[-*•]\s+|#{1,6}\s+)/, "").trim())
    .filter((line) => line.length > 15);
}

/**
 * Returns the two ratios and the mean instruction length. A prompt with no instruction
 * lines scores zero rather than dividing by nothing — an unstructured wall of text is a
 * real failure to grade, not an absence of data.
 */
export function measure(text) {
  const steps = instructionsIn(text);
  if (!steps.length) {
    return { steps: 0, failure: 0, because: 0, chars: 0 };
  }
  const failure = steps.filter((step) => FAILURE.test(step)).length / steps.length;
  const because = steps.filter((step) => BECAUSE.test(step)).length / steps.length;
  const chars = steps.reduce((sum, step) => sum + step.length, 0) / steps.length;
  return {
    steps: steps.length,
    failure: Number(failure.toFixed(3)),
    because: Number(because.toFixed(3)),
    chars: Math.round(chars),
  };
}

/**
 * Floors derived from the 245 published starters that have gradeable instruction lines,
 * not from judgement. A draft has to be at least as specific as the median published
 * starter on both axes that discriminate: failure median 0.391, characters median 127.
 * Roughly a quarter of what is already on the site clears both, which is the intended
 * severity — generated drafts should beat the average, not match it.
 *
 * `because` is measured and reported but deliberately not gated. Across the whole corpus
 * its median is 0.053, so a floor on it would reject everything including the best
 * material here; a measure that cannot separate good from bad is not a gate.
 */
export const FLOOR = { steps: 8, failure: 0.4, chars: 130 };

export function passes(text) {
  const m = measure(text);
  const reasons = [];
  if (m.steps < FLOOR.steps) reasons.push(`only ${m.steps} instruction lines, needs ${FLOOR.steps}`);
  if (m.failure < FLOOR.failure)
    reasons.push(
      `names a failure mode in ${Math.round(m.failure * 100)}% of steps, needs ${FLOOR.failure * 100}%`,
    );
  if (m.chars < FLOOR.chars)
    reasons.push(`steps average ${m.chars} characters, needs ${FLOOR.chars}`);
  return { ok: reasons.length === 0, measure: m, reasons };
}
