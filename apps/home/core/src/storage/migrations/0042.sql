-- The old builder's scenes go (ADR 30, *Start fresh*): a layout's scene is the geometry engine's
-- document alone (`layout_document`), and a scene stored in the old shape is not read. Each
-- version keeps its strings, with the module counts and planes its scene gave them.
DROP TABLE layout_scene;
