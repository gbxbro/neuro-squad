import { z } from "zod";
import {
  LimitsConfigSchema,
  ModeIdSchema,
  ModelCatalogEntrySchema,
  ModelPresetSchema,
  OutcomeRatingSchema,
  PlanSchema,
  PresetNameSchema,
  RepoEntrySchema,
  RoleEffortMapSchema,
  RoleModelMapSchema,
  RoleTemperatureMapSchema,
  RunLimitsOverrideSchema,
  StageApprovalModeSchema,
  StageNameSchema,
} from "../domain/types";

export const CreateRunBodySchema = z.object({
  taskKey: z.string().trim().min(1),
  mode: ModeIdSchema,
  prompt: z.string().trim().min(1),
  repoPath: z.string().trim().min(1),
  baseBranch: z.string().trim().min(1).optional(),
  stageApprovalMode: StageApprovalModeSchema.optional(),
  presetId: PresetNameSchema.optional(),
  modelOverrides: RoleModelMapSchema.optional(),
  effortOverrides: RoleEffortMapSchema.optional(),
  temperatureOverrides: RoleTemperatureMapSchema.optional(),
  limitsOverride: RunLimitsOverrideSchema.optional(),
  extraPinnedSkills: z.array(z.string().min(1)).optional(),
  startFromStage: StageNameSchema.optional(),
  approvedPlan: PlanSchema.optional(),
});

export const ApproveRunBodySchema = z
  .object({
    action: z.enum(["approve", "revise"]).optional(),
    stage: StageNameSchema.optional(),
    plan: PlanSchema.optional(),
    feedback: z.string().optional(),
    answers: z.record(z.string(), z.string()).optional(),
  })
  .default({});

export const HandoffRunBodySchema = z
  .object({
    taskKey: z.string().trim().min(1).optional(),
    prompt: z.string().trim().min(1).optional(),
    stageApprovalMode: StageApprovalModeSchema.optional(),
    presetId: PresetNameSchema.optional(),
    modelOverrides: RoleModelMapSchema.optional(),
    effortOverrides: RoleEffortMapSchema.optional(),
    temperatureOverrides: RoleTemperatureMapSchema.optional(),
    limitsOverride: RunLimitsOverrideSchema.optional(),
    extraPinnedSkills: z.array(z.string().min(1)).optional(),
  })
  .default({});

export const RetryRunBodySchema = z
  .object({
    presetId: PresetNameSchema.optional(),
    modelOverrides: RoleModelMapSchema.optional(),
    effortOverrides: RoleEffortMapSchema.optional(),
    temperatureOverrides: RoleTemperatureMapSchema.optional(),
    limitsOverride: RunLimitsOverrideSchema.optional(),
  })
  .default({});

export const CompleteRunBodySchema = z
  .object({
    outcomeRating: OutcomeRatingSchema.optional(),
  })
  .default({});

// Strictly bounded to non-secret SettingKey values (Rule 4: never store API keys in SQLite)
export const UpdateSettingsBodySchema = z
  .object({
    model_catalog: z.array(ModelCatalogEntrySchema).optional(),
    model_presets: z.array(ModelPresetSchema).optional(),
    role_defaults: RoleModelMapSchema.optional(),
    role_efforts: RoleEffortMapSchema.optional(),
    role_temperatures: RoleTemperatureMapSchema.optional(),
    repos: z.array(RepoEntrySchema).optional(),
    limits: LimitsConfigSchema.partial().optional(),
  })
  .strict();

export const UpdateInstructionBodySchema = z.object({
  raw: z.string().min(1),
});

export const InstructionTypeSchema = z.enum(["agents", "skills"]);
export const SAFE_INSTRUCTION_ID = /^[a-zA-Z0-9._-]+$/;
