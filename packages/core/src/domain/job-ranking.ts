import { z } from "zod";
import { JobSchema } from "./job.js";
import { UserProfileSchema } from "./user-profile.js";
import { JobSearchCriteriaSchema } from "./job-search-criteria.js";

export const RankingFactorsSchema = z.object({
  skillsMatch: z.number().min(0).max(1),
  experienceMatch: z.number().min(0).max(1),
  salaryFit: z.number().min(0).max(1),
  locationFit: z.number().min(0).max(1),
  remoteFit: z.number().min(0).max(1),
  companyPriority: z.number().min(0).max(1),
  recency: z.number().min(0).max(1),
  employmentTypeFit: z.number().min(0).max(1),
  visaSponsorshipFit: z.number().min(0).max(1),
  languageFit: z.number().min(0).max(1),
});

export type RankingFactors = z.infer<typeof RankingFactorsSchema>;

export interface RankedJob {
  readonly job: z.infer<typeof JobSchema>;
  readonly score: number;
  readonly factors: RankingFactors;
}

export const defaultRankingWeights: RankingFactors = {
  skillsMatch: 0.25,
  experienceMatch: 0.15,
  salaryFit: 0.15,
  locationFit: 0.1,
  remoteFit: 0.05,
  companyPriority: 0.1,
  recency: 0.05,
  employmentTypeFit: 0.05,
  visaSponsorshipFit: 0.05,
  languageFit: 0.05,
};

export function calculateRankingFactors(
  job: z.infer<typeof JobSchema>,
  profile: z.infer<typeof UserProfileSchema>,
  criteria: z.infer<typeof JobSearchCriteriaSchema>,
): RankingFactors {
  const skillsMatch = calculateSkillsMatch(job.skills, profile.skills);
  const experienceMatch = calculateExperienceMatch(job.experience, profile.experience);
  const salaryFit = calculateSalaryFit(job.salary, profile.preferredSalary);
  const locationFit = calculateLocationFit(job.location, profile.preferredLocation);
  const remoteFit = calculateRemoteFit(job.remote, profile.preferredRemote, criteria.remote);
  const companyPriority = calculateCompanyPriority(job.company, profile.companyPriorities);
  const recency = calculateRecency(job.postedAt);
  const employmentTypeFit = calculateEmploymentTypeFit(job.employmentType, profile.preferredEmploymentType);
  const visaSponsorshipFit = calculateVisaSponsorshipFit(job.visaSponsorship, profile.visaSponsorship);
  const languageFit = calculateLanguageFit(job.language, profile.language);

  return {
    skillsMatch,
    experienceMatch,
    salaryFit,
    locationFit,
    remoteFit,
    companyPriority,
    recency,
    employmentTypeFit,
    visaSponsorshipFit,
    languageFit,
  };
}

export function calculateOverallScore(
  factors: RankingFactors,
  weights: RankingFactors = defaultRankingWeights,
): number {
  return (
    factors.skillsMatch * weights.skillsMatch +
    factors.experienceMatch * weights.experienceMatch +
    factors.salaryFit * weights.salaryFit +
    factors.locationFit * weights.locationFit +
    factors.remoteFit * weights.remoteFit +
    factors.companyPriority * weights.companyPriority +
    factors.recency * weights.recency +
    factors.employmentTypeFit * weights.employmentTypeFit +
    factors.visaSponsorshipFit * weights.visaSponsorshipFit +
    factors.languageFit * weights.languageFit
  );
}

function calculateSkillsMatch(
  jobSkills: readonly string[],
  profileSkills: readonly string[],
): number {
  if (profileSkills.length === 0) return 0.5;
  const normalizedJob = jobSkills.map((s) => s.toLowerCase());
  const normalizedProfile = profileSkills.map((s) => s.toLowerCase());
  const matches = normalizedJob.filter((s) => normalizedProfile.includes(s)).length;
  return jobSkills.length > 0 ? matches / jobSkills.length : 0.5;
}

function calculateExperienceMatch(
  jobExperience: string | undefined,
  _profileExperience: string | undefined,
): number {
  if (!jobExperience) return 0.5;
  if (!_profileExperience) return 0.5;
  return 1.0;
}

function calculateSalaryFit(
  jobSalary: { min: number; max: number } | undefined,
  preferredSalary: { min: number; max: number } | undefined,
): number {
  if (!jobSalary || !preferredSalary) return 0.5;
  const overlapMin = Math.max(jobSalary.min, preferredSalary.min);
  const overlapMax = Math.min(jobSalary.max, preferredSalary.max);
  if (overlapMin > overlapMax) return 0;
  const jobRange = jobSalary.max - jobSalary.min;
  if (jobRange === 0) return preferredSalary.min <= jobSalary.min && preferredSalary.max >= jobSalary.max ? 1 : 0;
  return (overlapMax - overlapMin) / jobRange;
}

function calculateLocationFit(
  _jobLocation: { city: string; country: string },
  _preferredLocation: { city?: string; country?: string } | undefined,
): number {
  if (!_preferredLocation) return 0.5;
  if (_jobLocation.country.toLowerCase() !== _preferredLocation.country?.toLowerCase()) return 0.2;
  if (_jobLocation.city.toLowerCase() === _preferredLocation.city?.toLowerCase()) return 1.0;
  return 0.7;
}

function calculateRemoteFit(
  jobRemote: boolean,
  preferredRemote: boolean,
  criteriaRemote: boolean | undefined,
): number {
  if (criteriaRemote !== undefined) {
    return jobRemote === criteriaRemote ? 1 : 0;
  }
  if (jobRemote) return 1;
  return preferredRemote ? 0.3 : 1;
}

function calculateCompanyPriority(
  company: string,
  priorityCompanies: readonly string[],
): number {
  if (priorityCompanies.length === 0) return 0.5;
  return priorityCompanies.some(
    (c) => c.toLowerCase() === company.toLowerCase(),
  )
    ? 1.0
    : 0.0;
}

function calculateRecency(postedAt: string): number {
  const posted = new Date(postedAt).getTime();
  const now = Date.now();
  const daysSincePosted = (now - posted) / (1000 * 60 * 60 * 24);
  if (daysSincePosted <= 1) return 1.0;
  if (daysSincePosted <= 7) return 0.9;
  if (daysSincePosted <= 14) return 0.7;
  if (daysSincePosted <= 30) return 0.5;
  if (daysSincePosted <= 60) return 0.3;
  return 0.1;
}

function calculateEmploymentTypeFit(
  jobType: string,
  preferredType: string | undefined,
): number {
  if (!preferredType) return 0.5;
  return jobType === preferredType ? 1 : 0.3;
}

function calculateVisaSponsorshipFit(
  jobSponsors: boolean,
  needsSponsorship: boolean,
): number {
  if (!needsSponsorship) return 1;
  return jobSponsors ? 1 : 0;
}

function calculateLanguageFit(jobLanguage: string, profileLanguage: string): number {
  return jobLanguage.toLowerCase() === profileLanguage.toLowerCase() ? 1 : 0.3;
}
