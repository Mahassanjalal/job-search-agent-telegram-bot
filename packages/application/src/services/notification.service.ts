import type {IUserRepository,ICacheRepository,ILogger,UserProfile} from "@job-search-bot/core";import type {JobSearchService} from "./job-search.service.js";import type {JobIngestionService} from "./job-ingestion.service.js";
export interface NotificationServiceDependencies{readonly userRepository:IUserRepository;readonly cacheRepository:ICacheRepository;readonly jobSearchService:JobSearchService;readonly jobIngestionService:JobIngestionService;readonly logger:ILogger;}
export interface NotificationRunSummary{checked:number;due:number;delivered:number;failed:number;}
export class NotificationService{
 constructor(private readonly deps:NotificationServiceDependencies){}
 async subscribe(userId:string,interval:"daily"|"weekly"):Promise<void>{const result=await this.deps.userRepository.findById(userId);if(!result.ok)throw new Error("Profile not found. Set up your profile first.");const saved=await this.deps.userRepository.save({...result.value,notificationEnabled:true,searchInterval:interval,lastNotificationAt:undefined});if(!saved.ok)throw saved.error;}
 async unsubscribe(userId:string):Promise<void>{const result=await this.deps.userRepository.findById(userId);if(!result.ok)return;const saved=await this.deps.userRepository.save({...result.value,notificationEnabled:false,searchInterval:"manual"});if(!saved.ok)throw saved.error;}
 async runDueNotifications(deliver:(chatId:string,message:string)=>Promise<unknown>):Promise<NotificationRunSummary>{const result=await this.deps.userRepository.findSubscribed();if(!result.ok)throw result.error;let due=0,delivered=0,failed=0;
 for(const profile of result.value){if(!this.isDue(profile))continue;due++;try{if(!profile.skills.length&&!profile.preferredLocation){this.deps.logger.warn({userId:profile.userId},"Skipping alert: candidate profile has no search criteria");continue;}
 const request={userId:profile.userId,skills:profile.skills,location:profile.preferredLocation?profile.preferredLocation.city+", "+profile.preferredLocation.country:undefined,remote:profile.preferredRemote?true:undefined,maxResults:10};
 await this.deps.jobIngestionService.fetchAndPersist(request);const found=await this.deps.jobSearchService.searchJobs(request);const fresh=[];
 for(const job of found.jobs){const key="job-alert:"+profile.userId+":"+job.id;const exists=await this.deps.cacheRepository.get<boolean>(key);if(exists.ok&&exists.value)continue;fresh.push(job);}
 if(fresh.length){const lines=fresh.slice(0,5).map((j,i)=>(i+1)+". "+j.title+" — "+j.company+"\n"+j.location+"\n"+j.url);await deliver(profile.telegramChatId,"Your "+profile.searchInterval+" job alert: "+fresh.length+" new match(es)\n\n"+lines.join("\n\n"));for(const job of fresh){const saved=await this.deps.cacheRepository.set("job-alert:"+profile.userId+":"+job.id,true,30*86400);if(!saved.ok)this.deps.logger.warn({jobId:job.id,userId:profile.userId},"Could not persist notification deduplication key");}}
 const savedProfile=await this.deps.userRepository.save({...profile,lastNotificationAt:new Date().toISOString()});if(!savedProfile.ok)throw savedProfile.error;delivered++;
 }catch(error){failed++;this.deps.logger.error({userId:profile.userId,error:error instanceof Error?error.message:String(error)},"Scheduled job alert failed");}}
 return{checked:result.value.length,due,delivered,failed};}
 private isDue(p:UserProfile):boolean{if(!p.notificationEnabled||p.searchInterval==="manual")return false;if(!p.lastNotificationAt)return true;const period=p.searchInterval==="daily"?86400000:7*86400000;return Date.now()-new Date(p.lastNotificationAt).getTime()>=period;}
}
