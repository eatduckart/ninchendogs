interface LibraryAction {
  readonly id: number;
  readonly name: string;
  readonly action: string;
}

interface FileRecord {
  readonly dog: string;
  readonly kind: string;
  readonly path: string;
  readonly action_id?: number | null;
  readonly actionId?: number | null;
  readonly task_id?: string;
  readonly meshyTaskId?: string;
  readonly sha256?: string;
}

export interface PackRecipeClips {
  readonly clips?: readonly string[];
  readonly clipSources?: Readonly<Record<string, {
    readonly kind: 'meshy';
    readonly actionId: number;
    readonly receipt: string;
  }>>;
}

interface Library {
  readonly libraryActions: readonly LibraryAction[];
  readonly receipts: { readonly files: readonly FileRecord[] };
}

export declare function loadDeniedActions(): { readonly ids: readonly number[]; readonly namePatterns: readonly string[] };
export declare function checkTasksAndReceipts(input: Library & {
  readonly tasks: {
    readonly dogs: Readonly<Record<string, { readonly clips: Readonly<Record<string, unknown>> }>>;
    readonly files: readonly FileRecord[];
  };
}): string[];
export declare function checkPackClips(input: Library & {
  readonly packId: string;
  readonly rig: string;
  readonly boundClips: readonly string[];
  readonly modelClips: readonly string[];
  readonly recipe?: PackRecipeClips;
}): string[];
