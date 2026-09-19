// Records that live in PlanCompletion's map but are NOT reading plans — a
// finished "Her Story" piece (`story:<id>`, dev-guide §11d) and a finished
// "False Friends" deck (`deck:<id>`, §11e). They count as a completed plan
// for the badge counters and the Activity list, and for nothing else: no
// "Started a new plan" milestone, no email soft-ask trigger, no plan
// analytics, no day-one routing, no `has_started_plan`.
export const SIDE_PLAN_PREFIXES: readonly string[] = ['story:', 'deck:'];
export const isSidePlanSlug = (slug: string): boolean => SIDE_PLAN_PREFIXES.some(p => slug.startsWith(p));
