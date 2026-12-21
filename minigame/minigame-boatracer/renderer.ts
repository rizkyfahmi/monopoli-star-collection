/** Boat Racer — Renderer class wrapping canvas draw functions */

import type { Game } from './types';
import { getTrackPose } from './scenery';
import {
  drawRiverAndBanks,
  drawWakeAndParticles,
  drawKayak,
  drawStartMarker,
  drawFinishLine,
} from './render';

export class BoatRacerRenderer {
  draw(ctx: CanvasRenderingContext2D, game: Game, waterTime: number): void {
    const scenery = game.scenery;
    const { width, height } = scenery;

    ctx.clearRect(0, 0, width, height);
    drawRiverAndBanks(ctx, scenery);
    drawStartMarker(ctx, scenery);
    drawFinishLine(ctx, scenery);
    drawWakeAndParticles(ctx, game, scenery);

    for (const racer of game.racers) {
      const pose = getTrackPose(scenery, racer.index, racer.progress);
      drawKayak(ctx, racer, pose, waterTime);
    }
  }
}