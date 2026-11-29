// The camera a studio draws through: in perspective, or in parallel as a plan on paper is.
import type { OrthographicCamera, PerspectiveCamera } from "three";

export type Lens = PerspectiveCamera | OrthographicCamera;
