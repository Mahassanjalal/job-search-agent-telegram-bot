import type {IUserRepository,ILogger} from "@job-search-bot/core";import {createUserProfile,createLocation} from "@job-search-bot/core";import {UserProfileTool} from "@job-search-bot/tools";import type {UpdateProfileRequestDto,ProfileResponseDto} from "../dto/user-profile.dto.js";
export interface UserProfileServiceDependencies{readonly userRepository:IUserRepository;readonly logger:ILogger;}
export class UserProfileService{
 private readonly tool:UserProfileTool;constructor(private readonly deps:UserProfileServiceDependencies){this.tool=new UserProfileTool({userRepository:deps.userRepository,logger:deps.logger});}
 async getProfile(userId:string):Promise<ProfileResponseDto|null>{const p=await this.tool.getProfile(userId);return p?this.toDto(p):null;}
 async updateProfile(request:UpdateProfileRequestDto):Promise<ProfileResponseDto>{
 const existing=await this.tool.getProfile(request.userId);
 const country=request.preferredLocationCountry??existing?.preferredLocation?.country??"ZZ";
 const location=request.preferredLocation?createLocation({city:request.preferredLocation.trim(),country,remote:request.preferredRemote??existing?.preferredRemote??false}):existing?.preferredLocation;
 const min=request.preferredSalaryMin;const max=request.preferredSalaryMax;
 const salary=min!==undefined||max!==undefined?{min:min??existing?.preferredSalary?.min??0,max:max??existing?.preferredSalary?.max??Number.MAX_SAFE_INTEGER,currency:request.preferredSalaryCurrency??existing?.preferredSalary?.currency??"USD"}:existing?.preferredSalary;
 const profile=createUserProfile({userId:request.userId,telegramChatId:existing?.telegramChatId??request.userId,skills:request.skills??existing?.skills??[],experience:request.experience??existing?.experience,preferredSalary:salary,preferredLocation:location,preferredEmploymentType:existing?.preferredEmploymentType,preferredRemote:request.preferredRemote??existing?.preferredRemote??false,maxSearchDistance:existing?.maxSearchDistance??50,visaSponsorship:request.visaSponsorship??existing?.visaSponsorship??false,language:existing?.language??"en",companyPriorities:existing?.companyPriorities??[],notificationEnabled:request.notificationEnabled??existing?.notificationEnabled??false,searchInterval:request.searchInterval??existing?.searchInterval??"manual",lastNotificationAt:existing?.lastNotificationAt,createdAt:existing?.createdAt});
 const saved=await this.tool.saveProfile(profile);return this.toDto(saved);
 }
 private toDto(p:import("@job-search-bot/core").UserProfile):ProfileResponseDto{return{userId:p.userId,skills:p.skills,experience:p.experience,preferredSalary:p.preferredSalary?`${p.preferredSalary.min} - ${p.preferredSalary.max} ${p.preferredSalary.currency}`:undefined,preferredLocation:p.preferredLocation?`${p.preferredLocation.city}, ${p.preferredLocation.country}`:undefined,preferredRemote:p.preferredRemote,visaSponsorship:p.visaSponsorship,notificationEnabled:p.notificationEnabled,searchInterval:p.searchInterval,createdAt:p.createdAt,updatedAt:p.updatedAt};}
}
