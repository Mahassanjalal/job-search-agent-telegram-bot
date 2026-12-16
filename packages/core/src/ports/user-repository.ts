import type { Result } from "../types/result.js";
import type { UserProfile } from "../domain/user-profile.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";
export interface IUserRepository {
 findById(userId:string):Promise<Result<UserProfile,DatabaseError>>;
 findByTelegramChatId(chatId:string):Promise<Result<UserProfile,DatabaseError>>;
 findSubscribed():Promise<Result<readonly UserProfile[],DatabaseError>>;
 save(profile:UserProfile):Promise<Result<UserProfile,DatabaseError>>;
 delete(userId:string):Promise<Result<void,DatabaseError>>;
}
