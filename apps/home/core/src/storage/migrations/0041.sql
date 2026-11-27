-- A layout version's geometry-engine document (ADR 30), owned by the layout module: the document as
-- `crates/scene` saves it, beside the old builder's `layout_scene` until the editor on the engine
-- replaces that builder.
CREATE TABLE layout_document (
  layout INTEGER PRIMARY KEY REFERENCES layout (id),
  document TEXT NOT NULL
) STRICT;
