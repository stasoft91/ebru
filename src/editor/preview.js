import {ViscousBath} from '../bath/engine.js';
import {exportBathOptions} from '../bath/quality.js';
import {sceneTools} from './project.js';

export class EditorBath {
  constructor(score, analysis, width=640) {
    this.canvas = document.createElement('canvas');
    this.bath = new ViscousBath(this.canvas,exportBathOptions(width));
    this.reset(score,analysis);
  }
  reset(score, analysis) {
    this.score = score;
    this.analysis = analysis;
    this.frame = this.dropIndex = this.sceneIndex = 0;
    this.bath.reset(score.project.seed,score.scenes[0].palette,'veins');
    this.bath.settings.viscosity = .55;
    this.bath.settings.drag = 4.5;
  }
  advance(target, budget=Infinity) {
    const end = Math.min(target,this.frame+budget);
    while (this.frame < end) {
      const time = (this.frame+.5)/60;
      while (this.score.scenes[this.sceneIndex+1]?.start <= time) this.sceneIndex++;
      while (this.score.drops[this.dropIndex]?.contact <= this.frame+1) {
        const drop = this.score.drops[this.dropIndex++];
        this.bath.recipe = drop.palette;
        this.bath.deposit(drop.x,drop.y,drop.radius,drop.pigment,{durationSteps:drop.steps});
      }
      const bass = this.analysis.bass[Math.round(time/this.analysis.step)] || 0;
      this.bath.step(sceneTools(this.score,this.sceneIndex,time,bass));
      this.frame++;
    }
  }
  draw() { this.bath.draw(); }
  dispose() { this.bath.dispose(); }
}
