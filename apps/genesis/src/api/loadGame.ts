import { z } from 'zod';
import { createEndpoint } from 'zitejs/backend';
import { zite } from 'zitejs/db';

export default createEndpoint({
  description: 'Loads or creates a save game for the current player',
  authenticated: true,
  inputSchema: z.object({}),
  outputSchema: z.object({
    id: z.string(),
    biomass: z.number(),
    dna: z.number(),
    clickerLevel: z.number(),
    gridState: z.string().nullable(),
    researchedNodes: z.string().nullable(),
    totalClicks: z.number(),
    peakPopulation: z.number(),
    lastTickAt: z.string().nullable(),
  }),
  execute: async ({ context }) => {
    const { records } = await zite.saveGames.findAll({
      filters: { player: context.user.id },
      limit: 1,
    });

    if (records.length > 0) {
      const r = records[0];
      return {
        id: r.id,
        biomass: r.biomass ?? 0,
        dna: r.dna ?? 50,
        clickerLevel: r.clickerLevel ?? 1,
        gridState: r.gridState ?? null,
        researchedNodes: r.researchedNodes ?? null,
        totalClicks: r.totalClicks ?? 0,
        peakPopulation: r.peakPopulation ?? 0,
        lastTickAt: r.lastTickAt ?? null,
      };
    }

    const created = await zite.saveGames.create({
      record: {
        saveName: 'Welt 1',
        player: [context.user.id],
        biomass: 0,
        dna: 50,
        clickerLevel: 1,
        gridState: null,
        researchedNodes: null,
        totalClicks: 0,
        peakPopulation: 0,
        lastTickAt: new Date().toISOString(),
      },
    });

    return {
      id: created.id,
      biomass: 0,
      dna: 50,
      clickerLevel: 1,
      gridState: null,
      researchedNodes: null,
      totalClicks: 0,
      peakPopulation: 0,
      lastTickAt: new Date().toISOString(),
    };
  },
});
