export { AppConfig } from "./app-config.js";

export {
  InboxDataSchema,
  InboxError,
  InboxVersionSchema,
  SequenceSchema,
  SnapshotSchema,
  SyncSchema,
  ingestContract,
  snapshotContract,
  syncContract,
  type InboxData,
  type InboxVersion,
  type Snapshot,
  type Sync,
} from "./inbox/contracts.js";

export { InboxStore } from "./inbox/store.js";

export {
  ingest,
  snapshot,
  sync,
  inboxCapabilities,
} from "./inbox/capabilities.js";

export { FileInspector } from "./file-inspector.js";

export {
  ReadOutput,
  ResourceNotFound,
  SearchMatch,
  SearchOutput,
  inspectFileContract,
  readContract,
  searchContract,
} from "./contracts.js";

export { capabilities, inspectFile } from "./inspect-file.js";

export {
  briefCapabilities,
  getCurrentBrief,
  getCurrentBriefContract,
  listQueuedArchives,
  listQueuedArchivesContract,
  markBriefItem,
  markBriefItemContract,
  publishBrief,
  publishBriefContract,
  recordArchiveSync,
  recordArchiveSyncContract,
  upsertBriefClients,
  upsertBriefClientsContract,
} from "./brief/capabilities.js";

export { mergeBriefView, type MergeBriefViewInput } from "./brief/merge.js";

export {
  BriefArchiveSyncSchema,
  BriefArchiveSyncStateSchema,
  BriefClientSchema,
  BriefError,
  BriefErrorCodeSchema,
  BriefItemSchema,
  BriefMarkKindSchema,
  BriefMarkSchema,
  BriefRunSchema,
  BriefSectionSchema,
  BriefSlotSchema,
  BriefSnapshotSchema,
  BriefSourceHealthSchema,
  BriefSourceKindSchema,
  BriefSourceStatusSchema,
  BriefSyncStateSchema,
  ClientBriefSectionSchema,
  CurrentBriefViewSchema,
  type BriefArchiveSync,
  type BriefArchiveSyncState,
  type BriefClient,
  type BriefErrorCode,
  type BriefItem,
  type BriefMark,
  type BriefMarkKind,
  type BriefRun,
  type BriefSection,
  type BriefSlot,
  type BriefSnapshot,
  type BriefSourceHealth,
  type BriefSourceKind,
  type BriefSourceStatus,
  type BriefSyncState,
  type ClientBriefSection,
  type CurrentBriefView,
} from "./brief/model.js";

export { BriefPort, type BriefPortService } from "./brief/port.js";

export {
  deleteInboxRule,
  deleteInboxRuleContract,
  getRankedInbox,
  getRankedInboxContract,
  rankedCapabilities,
  setIncidentTier,
  setIncidentTierContract,
} from "./ranked/capabilities.js";

export {
  NOISE_FLOOR,
  NOW_SCORE,
  SOON_SCORE,
  feedFromBatch,
  feedFromBrief,
  incidentNumberCandidates,
  mergeRankedInbox,
  predictTier,
  type Candidate,
  type FeedBase,
  type MergeRankedInboxInput,
} from "./ranked/merge.js";

export {
  ActiveTierSchema,
  AppliedRuleSchema,
  ArchiveReasonSchema,
  FeedSourceSchema,
  FeedbackSnapshotSchema,
  IncidentSchema,
  IncidentSummarySchema,
  InboxCorrectionSchema,
  InboxRuleSchema,
  ProjectBadgeSchema,
  RankedInboxError,
  RankedInboxErrorCodeSchema,
  RankedInboxSchema,
  RuleChoiceSchema,
  RuleScopeSchema,
  SetIncidentTierInputSchema,
  ThreadMessageSchema,
  TierActionSchema,
  TierChangeSchema,
  TierOverrideSchema,
  TierSchema,
  activeTiers,
  canSyncMailboxArchive,
  compareIncidents,
  formatIncidentNumber,
  normalizeMatchValue,
  ruleIdOf,
  ruleLabelFor,
  ruleMatchKey,
  tierLabels,
  uniqueItemIds,
  type ActiveTier,
  type AppliedRule,
  type ArchiveReason,
  type FeedSource,
  type FeedbackSnapshot,
  type Incident,
  type IncidentSummary,
  type InboxCorrection,
  type InboxRule,
  type ProjectBadge,
  type RankedInbox,
  type RankedInboxErrorCode,
  type RuleChoice,
  type RuleScope,
  type SetIncidentTierInput,
  type ThreadMessage,
  type TierAction,
  type Tier,
  type TierChange,
  type TierOverride,
} from "./ranked/model.js";

export {
  InboxFeedbackPort,
  type InboxFeedbackPortService,
} from "./ranked/port.js";

export {
  AccountErrorSchema,
  ActionSchema,
  ArchiveActionSchema,
  ArchiveRecordSchema,
  BandSchema,
  CategorySchema,
  InboxItemSchema,
  JudgementSchema,
  LabelActionSchema,
  LabelRecordSchema,
  LabelsFileSchema,
  MessageSchema,
  PrioritiesFileSchema,
  RankedFileSchema,
  RankedRowSchema,
  RunFileSchema,
  RunSchema,
  SourceHealthSchema,
  SourceSchema,
  TagBadgeSchema,
  TodoSchema,
  TodosFileSchema,
  TopicMemberSchema,
  TopicSchema,
  TopicSummaryPersonSchema,
  TopicSummarySchema,
  TurnSchema,
  toActions,
  toInboxItems,
  type AccountError,
  type Action,
  type ArchiveAction,
  type ArchiveRecord,
  type Band,
  type Category,
  type InboxItem,
  type InboxSnapshot,
  type Judgement,
  type LabelAction,
  type LabelRecord,
  type LabelsFile,
  type Message,
  type PrioritiesFile,
  type RankedFile,
  type RankedRow,
  type Run,
  type RunFile,
  type Source,
  type SavedRun,
  type SourceHealth,
  type TagBadge,
  type Todo,
  type TodosFile,
  type Topic,
  type TopicMember,
  type TopicSummary,
  type TopicSummaryPerson,
  type Turn,
} from "./inbox/model.js";

export {
  findLeaks,
  redactSavedRun,
  savedRunPrivateValues,
} from "./inbox/redact.js";

export {
  LoadedRunError,
  readSavedRun,
  type LoadedRun,
} from "./inbox/saved-run.js";

export {
  inspectMachine,
  runInspectMachine,
  type InspectOutcome,
} from "./inspect-machine.js";

export {
  FileStatsError,
  FileStatsSchema,
  formatFileStats,
  summarizeBytes,
  summarizeText,
  type FileStats,
} from "./stats.js";
