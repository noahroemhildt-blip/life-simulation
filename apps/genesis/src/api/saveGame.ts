import { z } from 'zod';
import { createEndpoint } from 'zitejs/backend';
import { zite } from 'zitejs/db';

export default createEndpoint({
  description: 'Saves the current game state for the player',
  authenticated: true,
  inputSchema: z.object({
    saveId: z.string(),
    biomass: z.number(),
    dna: z.number(),
    clickerLevel: z.number(),
    gridState: z.string(),
    researchedNodes: z.string(),
    totalClicks: z.number(),
    peakPopulation: z.number(),
  }),
  outputSchema: z.object({ success: z.boolean() }),
  execute: async ({ input }) => {
    await zite.saveGames.update({
      id: input.saveId,
      record: {
        biomass: input.biomass,
        dna: input.dna,
        clickerLevel: input.clickerLevel,
        gridState: input.gridState,
        researchedNodes: input.researchedNodes,
        totalClicks: input.totalClicks,
        peakPopulation: input.peakPopulation,
        lastTickAt: new Date().toISOString(),
      },
    });
    return { success: true };
  },
});
