export type TeamDraft = { teams: string[][]; activeIndex: number };

export function createTeamDraft(teams: string[][], teamCount: number): TeamDraft {
  const filled = Array.from({ length: teamCount }, (_, index) => [...(teams[index] ?? [])]);
  const firstEmpty = filled.findIndex((team) => team.length === 0);
  return { teams: filled, activeIndex: Math.max(0, firstEmpty) };
}

export function selectTeam(draft: TeamDraft, activeIndex: number): TeamDraft {
  return { ...draft, activeIndex };
}

export function joinTeam(draft: TeamDraft, officerId: string, teamSize: number): TeamDraft {
  if (draft.teams.some((team) => team.includes(officerId))) return draft;
  const order = [draft.activeIndex, ...draft.teams.keys()];
  const target = order.find((index) => draft.teams[index]!.length < teamSize);
  if (target === undefined) return draft;
  return {
    activeIndex: target,
    teams: draft.teams.map((team, index) => (index === target ? [...team, officerId] : team)),
  };
}

export function leaveTeam(draft: TeamDraft, officerId: string): TeamDraft {
  const index = draft.teams.findIndex((team) => team.includes(officerId));
  if (index < 0) return draft;
  return {
    activeIndex: index,
    teams: draft.teams.map((team) => team.filter((id) => id !== officerId)),
  };
}
