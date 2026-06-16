export type CategoryGroup =
  | "Development & IT"
  | "Design & creative"
  | "Writing & translation"
  | "Marketing & sales"
  | "Data & AI"
  | "Business & operations";

export const categoryGroups: Record<CategoryGroup, string[]> = {
  "Development & IT": [
    "Web development",
    "Mobile app development",
    "Backend development",
    "Software maintenance",
    "QA / testing",
    "DevOps / cloud",
    "Blockchain / smart contract"
  ],
  "Design & creative": [
    "UI/UX design",
    "Graphic design",
    "Brand identity",
    "Illustration",
    "Video / motion graphics",
    "3D / CAD"
  ],
  "Writing & translation": [
    "Copywriting",
    "Technical writing",
    "Translation / localization",
    "Editing / proofreading",
    "Content strategy"
  ],
  "Marketing & sales": [
    "SEO",
    "Social media marketing",
    "Performance ads",
    "Email marketing / CRM",
    "Sales lead generation"
  ],
  "Data & AI": ["Data analysis", "Data engineering", "AI automation", "Machine learning", "Prompt engineering"],
  "Business & operations": [
    "Virtual assistance",
    "Project management",
    "Business consulting",
    "Finance / accounting",
    "Legal / contract support"
  ]
};
