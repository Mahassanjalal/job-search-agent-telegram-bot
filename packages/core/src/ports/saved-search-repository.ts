import type { Result } from "../types/result.js";
import type { SavedSearch } from "../domain/saved-search.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface ISavedSearchRepository {
  findByUserId(userId: string): Promise<Result<SavedSearch[], DatabaseError>>;
  findById(id: string): Promise<Result<SavedSearch, DatabaseError>>;
  save(search: SavedSearch): Promise<Result<SavedSearch, DatabaseError>>;
  delete(id: string): Promise<Result<void, DatabaseError>>;
}
