export type DealSector = "Agro-Processing" | "Solid Minerals" | "Industrial Materials";
export type DealStatus = "Verified" | "Fabricator Quoted";

export interface LeanCanvas {
  problem: string;
  solution: string;
  uniqueValueProp: string;
  unfairAdvantage: string;
  customerSegments: string;
  keyMetrics: string;
  channels: string;
  costStructure: string;
  revenueStreams: string;
}

export interface Deal {
  id: string;
  title: string;
  sector: DealSector;
  hsCode: string;
  trlLevel: number;
  matchScore: number;
  status: DealStatus;
  marketMacro: {
    materialName: string;
    depositStates: string[];
    annualImportGapNgn: number;
    benchmarkPrice: string;
  };
  financials: {
    pilotCapexNgn: number;
    estimatedPaybackMonths: number;
    projectedGrossMarginPercent: number;
    targetRaiseNgn: number;
  };
  leanCanvas: LeanCanvas;
  fabrication: {
    fabricatorName: string;
    equipmentList: string[];
    buildTimelineWeeks: number;
    powerRequirementKw: number;
    capexQuoteNgn: number;
    quoteVerified: boolean;
  };
  technicalSpecs: {
    purityOrGrade: string;
    feedstockCapacityPerDay: string;
    ipStatus: string;
    researchLead: string;
    dueDiligenceDocs: string[];
  };
}

import seedDeals from "../../public/data/deals.json";

export const deals: Deal[] = seedDeals as Deal[];
