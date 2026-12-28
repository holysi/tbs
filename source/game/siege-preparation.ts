import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { createSiegePreparationOverlay } from './render-siege-preparation.ts';
import type { ScreenOverlay } from './screen-overlay.ts';
import { createTeamDraft, joinTeam, leaveTeam, selectTeam, type TeamDraft } from './siege-teams.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type SiegePreparationOptions = {
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  session: StrategySession;
  onRequestRender: () => void;
};

export type SiegePreparation = {
  openAttack(provinceId: string, officerIds: string[]): void;
  close(): void;
  update(snapshot: StrategySessionSnapshot): void;
  createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null;
  handleEscapeKey(snapshot: StrategySessionSnapshot): boolean;
};

export function createSiegePreparation(options: SiegePreparationOptions): SiegePreparation {
  const { content, contentAddress, strategyEngine, session, onRequestRender } = options;
  const { maximumSiegeTeams } = content.campaign!.settings;
  const teamSize = content.battleSettings.maximumUnitsPerSide;
  let attackProvinceId: string | null = null;
  let draft: TeamDraft = createTeamDraft([], maximumSiegeTeams);
  let confirmingAbandon = false;
  let wasDefending = false;

  function change(next: TeamDraft): void {
    draft = next;
    onRequestRender();
  }

  function listCandidates(state: StrategyState): string[] {
    if (attackProvinceId !== null) return strategyEngine.listAttackerIds(state, attackProvinceId, content);
    return strategyEngine.listDefenderChoices(state, content).map((entry) => entry.officerId);
  }

  function split(state: StrategyState, officerIds: string[]): TeamDraft {
    const teams = strategyEngine.suggestTeams(state, officerIds, content);
    const teamCount = attackProvinceId === null ? maximumSiegeTeams : Math.max(1, state.actionPoints);
    return createTeamDraft(teams.slice(0, teamCount), maximumSiegeTeams);
  }

  function listFighters(state: StrategyState): string[] {
    const waiting = strategyEngine.listDefenderChoices(state, content).filter((entry) => entry.needsTroops);
    return attackProvinceId !== null
      ? listCandidates(state)
      : listCandidates(state).filter((id) => !waiting.some((entry) => entry.officerId === id));
  }

  function setConfirmingAbandon(isConfirming: boolean): void {
    confirmingAbandon = isConfirming;
    onRequestRender();
  }

  function submit(): void {
    const teams = draft.teams.filter((team) => team.length > 0);
    const provinceId = attackProvinceId;
    attackProvinceId = null;
    session.submitCommand(
      provinceId === null ? { kind: 'choose-defenders', teams } : { kind: 'attack', provinceId, teams },
      session.getSnapshot().commandSequence,
    );
  }

  function cancel(): void {
    attackProvinceId = null;
    onRequestRender();
  }

  return {
    openAttack(provinceId: string, officerIds: string[]): void {
      const { state } = session.getSnapshot();
      attackProvinceId = provinceId;
      draft = split(state, officerIds.length > 0 ? officerIds : listCandidates(state));
      onRequestRender();
    },

    close(): void {
      attackProvinceId = null;
      confirmingAbandon = false;
      wasDefending = false;
    },

    update({ state }: StrategySessionSnapshot): void {
      const isDefending = state.phase === 'choosing-defenders';
      if (state.phase !== 'player-actions') attackProvinceId = null;
      if (isDefending && !wasDefending) {
        confirmingAbandon = false;
        draft = split(state, listFighters(state));
      }
      wasDefending = isDefending;
    },

    createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
      const { state, errorMessage } = snapshot;
      const isDefending = state.phase === 'choosing-defenders' && state.pendingBattle !== null;
      if (!isDefending && attackProvinceId === null) return null;
      const provinceId = isDefending ? state.pendingBattle!.provinceId : attackProvinceId!;
      return {
        overlayKind: isDefending ? 'defenders' : 'siege-preparation',
        preferredFocusKey: confirmingAbandon ? 'abandon-cancel' : 'siege-confirm',
        element: createSiegePreparationOverlay({
          content,
          contentAddress,
          state,
          strategyEngine,
          side: isDefending ? 'defender' : 'attacker',
          provinceId,
          draft,
          candidateIds: listCandidates(state),
          confirmingAbandon,
          errorMessage,
          onSelectTeam: (index) => change(selectTeam(draft, index)),
          onJoinTeam: (officerId) => change(joinTeam(draft, officerId, teamSize)),
          onLeaveTeam: (officerId) => change(leaveTeam(draft, officerId)),
          onSplitAutomatically: () => change(split(state, listFighters(state))),
          onReplenish(officerIds) {
            session.submitReplenishAll(session.getSnapshot().commandSequence, officerIds);
          },
          onConfirm: submit,
          onCancel: cancel,
          onRequestAbandon: () => setConfirmingAbandon(true),
          onCancelAbandon: () => setConfirmingAbandon(false),
          onConfirmAbandon() {
            confirmingAbandon = false;
            session.submitCommand({ kind: 'abandon-province' }, session.getSnapshot().commandSequence);
          },
        }),
      };
    },

    handleEscapeKey({ state }: StrategySessionSnapshot): boolean {
      if (confirmingAbandon) {
        setConfirmingAbandon(false);
        return true;
      }
      if (state.phase === 'choosing-defenders' || attackProvinceId === null) return false;
      cancel();
      return true;
    },
  };
}
