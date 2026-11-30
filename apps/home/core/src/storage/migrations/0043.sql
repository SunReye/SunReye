-- The document is the one writer of strings and the devices' types (ADR 34), owned by the layout
-- module. Each version's stored types move into its document's scene, a version without a
-- document gaining one that holds only them, and `layout_types` goes.
UPDATE layout_document
SET document = json_patch(document, json_object('scene', json(layout_types.types)))
FROM layout_types
WHERE layout_types.layout = layout_document.layout;

INSERT INTO layout_document (layout, document)
SELECT layout, json_object(
  'version', 1, 'nextId', 1,
  'scene', json_patch(json_object('buildings', json_array()), json(types))
)
FROM layout_types
WHERE layout NOT IN (SELECT layout FROM layout_document);

DROP TABLE layout_types;

-- The core's string id of each string of a document (ADR 34): by the document's random key and
-- the string's scene id, so a document carries no core id. Neither id is reused.
CREATE TABLE layout_string_key (
  key TEXT NOT NULL,
  scene INTEGER NOT NULL,
  string INTEGER NOT NULL REFERENCES pv_string (id),
  PRIMARY KEY (key, scene)
) STRICT, WITHOUT ROWID;
