import type { ISavedSearchRepository, IJobRepository, ILogger } from "@job-search-bot/core";
import { createSavedSearch } from "@job-search-bot/core";
import type { SavedSearch } from "@job-search-bot/core";
import type { JobSearchRequestDto } from "../dto/job-search.dto.js";

export interface SavedSearchServiceDependencies {
  readonly savedSearchRepository: ISavedSearchRepository;
  readonly jobRepository: IJobRepository;
  readonly logger: ILogger;
}

export class SavedSearchService {
  constructor(private readonly deps: SavedSearchServiceDependencies) {}

  async list(userId: string): Promise<SavedSearch[]> {
    const result = await this.deps.savedSearchRepository.findByUserId(userId);
    return result.match({ ok: (s) => s, err: () => [] });
  }

  async save(userId: string, chatId: string, name: string, criteria: JobSearchRequestDto): Promise<SavedSearch> {
    const search = createSavedSearch({
      userId,
      name,
      query: criteria.query,
      skills: criteria.skills ?? [],
      location: criteria.location,
      remote: criteria.remote,
      chatId,
    });
    const result = await this.deps.savedSearchRepository.save(search);
    return result.match({
      ok: (s) => s,
      err: (e) => { throw e; },
    });
  }

  async delete(id: string): Promise<void> {
    await this.deps.savedSearchRepository.delete(id);
  }
}
