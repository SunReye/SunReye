//! A shading table's rows as it holds them (ADR 37, #1009): packed, since nine cells in ten are
//! lit and a shadow covers neighbours alike. A row is its runs, each a cover and how many cells
//! in a row have it, up to its last shaded cell; a row that would pack no shorter is held as it
//! is. A wholly lit row is no bytes.

use std::ops::Range;

use crate::bytes::{Reader, Writer};
use crate::shade::WHOLE;

/// Rows of `width` cells each, packed one after the other.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Rows {
    width: usize,
    packed: Vec<u8>,
    /// Where each row ends in `packed`.
    ends: Vec<u32>,
}

impl Rows {
    /// No rows yet, each to be `width` cells.
    pub const fn of(width: usize) -> Self {
        Self {
            width,
            packed: Vec::new(),
            ends: Vec::new(),
        }
    }

    /// How many cells a row holds.
    pub const fn width(&self) -> usize {
        self.width
    }

    pub const fn len(&self) -> usize {
        self.ends.len()
    }

    pub const fn is_empty(&self) -> bool {
        self.ends.is_empty()
    }

    /// Adds `row`, of the rows' width.
    pub fn push(&mut self, row: &[u8]) {
        let from = self.packed.len();
        let shaded = row
            .iter()
            .rposition(|&cover| cover > 0)
            .map_or(0, |at| at + 1);
        let cells = row.get(..shaded).unwrap_or_default();
        for run in cells.chunk_by(|a, b| a == b) {
            let cover = run.first().copied().unwrap_or(0);
            let mut left = run.len();
            while left > 0 && self.packed.len() - from < self.width {
                let count = u8::try_from(left).unwrap_or(u8::MAX);
                self.packed.extend([cover, count]);
                left -= usize::from(count);
            }
        }
        if self.packed.len() - from >= self.width {
            self.packed.truncate(from);
            self.packed.extend_from_slice(row);
        }
        self.close();
    }

    /// Adds row `at` of `other`, as packed there: rows of the same width.
    pub fn push_from(&mut self, other: &Self, at: usize) {
        self.packed.extend_from_slice(other.row(at));
        self.close();
    }

    /// Ends the row whose bytes were added last.
    fn close(&mut self) {
        self.ends
            .push(u32::try_from(self.packed.len()).unwrap_or(u32::MAX));
    }

    /// Row `at`, packed; nothing for one it lacks.
    fn row(&self, at: usize) -> &[u8] {
        let end = |at: usize| self.ends.get(at).map(|&end| end as usize);
        let from = at.checked_sub(1).map_or(Some(0), end);
        from.zip(end(at))
            .and_then(|(from, to)| self.packed.get(from..to))
            .unwrap_or_default()
    }

    /// Whether row `at` is wholly lit.
    pub fn lit(&self, at: usize) -> bool {
        self.row(at).is_empty()
    }

    /// Writes row `at` into `into`, as many cells as that holds from the row's first.
    pub fn read(&self, at: usize, into: &mut [u8]) {
        self.read_span(at, 0..into.len(), into);
    }

    /// Writes the cells `span` of row `at` into `into`, from its first.
    pub fn read_span(&self, at: usize, span: Range<usize>, into: &mut [u8]) {
        into.fill(0);
        let row = self.row(at);
        if row.len() == self.width {
            let cells = row.get(span.start.min(row.len())..span.end.min(row.len()));
            for (into, &cover) in into.iter_mut().zip(cells.unwrap_or_default()) {
                *into = cover;
            }
            return;
        }
        let mut first = 0;
        for (&cover, &count) in row.iter().step_by(2).zip(row.iter().skip(1).step_by(2)) {
            let run = first..first + usize::from(count);
            first = run.end;
            if run.start >= span.end {
                break;
            }
            let within = run.start.max(span.start)..run.end.min(span.end);
            if cover > 0
                && !within.is_empty()
                && let Some(cells) =
                    into.get_mut(within.start - span.start..within.end - span.start)
            {
                cells.fill(cover);
            }
        }
    }

    /// The rows as bytes: where each ends, then all of them packed.
    pub fn write(&self, out: &mut Writer) {
        out.count(self.ends.len());
        for &end in &self.ends {
            out.u32(end);
        }
        out.bytes(&self.packed);
    }

    /// Rows [`Self::write`] wrote, each `width` cells; none where the bytes are not such rows.
    pub fn read_from(bytes: &mut Reader, width: usize) -> Option<Self> {
        let ends = (0..bytes.count()?)
            .map(|_| bytes.u32())
            .collect::<Option<Vec<u32>>>()?;
        let rows = Self {
            width,
            packed: bytes.bytes()?.to_vec(),
            ends,
        };
        let ordered = rows.ends.is_sorted();
        let whole = rows.ends.last().map_or(0, |&end| end as usize) == rows.packed.len();
        (ordered && whole && (0..rows.len()).all(|at| rows.sound(at))).then_some(rows)
    }

    /// Whether row `at` packs at most the rows' width of cells, each a cover.
    fn sound(&self, at: usize) -> bool {
        let row = self.row(at);
        if row.len() == self.width {
            return row.iter().all(|&cover| cover <= WHOLE);
        }
        let counts = || row.iter().skip(1).step_by(2);
        row.len() < self.width
            && row.len().is_multiple_of(2)
            && row.iter().step_by(2).all(|&cover| cover <= WHOLE)
            && counts().all(|&count| count > 0)
            && counts().map(|&count| usize::from(count)).sum::<usize>() <= self.width
    }
}

#[cfg(test)]
mod tests {
    use super::Rows;
    use crate::bytes::{Reader, Writer};

    /// Rows nine cells wide: lit, a shadow's run, covers that differ cell by cell (which pack no
    /// shorter than they are), a run to the row's end, and one longer than a count holds.
    fn rows() -> Vec<Vec<u8>> {
        vec![
            vec![0; 9],
            vec![0, 0, 64, 64, 64, 0, 0, 0, 0],
            vec![1, 2, 3, 4, 5, 6, 7, 8, 9],
            vec![0, 0, 0, 0, 0, 0, 0, 0, 7],
            vec![64; 9],
        ]
    }

    fn packed(width: usize, rows: &[Vec<u8>]) -> Rows {
        let mut packed = Rows::of(width);
        for row in rows {
            packed.push(row);
        }
        packed
    }

    fn read(rows: &Rows, at: usize) -> Vec<u8> {
        let mut row = vec![255; rows.width()];
        rows.read(at, &mut row);
        row
    }

    #[test]
    fn each_row_reads_back_as_it_was_added_whole_and_over_any_span() {
        let given = rows();
        let rows = packed(9, &given);

        let spans = (0..9).flat_map(|from| (from..=9).map(move |to| from..to));
        for (at, row) in given.iter().enumerate() {
            assert_eq!(&read(&rows, at), row);
            for span in spans.clone() {
                let mut cells = vec![255; span.len()];
                rows.read_span(at, span.clone(), &mut cells);

                assert_eq!(cells, row[span.clone()], "row {at}, {span:?}");
            }
        }
        assert_eq!(
            (0..5).map(|at| rows.lit(at)).collect::<Vec<_>>(),
            [true, false, false, false, false]
        );
    }

    #[test]
    fn a_run_longer_than_a_count_holds_reads_back() {
        let mut row = vec![0; 700];
        row[100..600].fill(64);
        let rows = packed(700, std::slice::from_ref(&row));

        assert_eq!(read(&rows, 0), row);
    }

    #[test]
    fn a_lit_row_takes_no_bytes_and_none_takes_more_than_its_cells() {
        let size = |rows: &[Vec<u8>]| {
            let mut out = Writer::default();
            packed(9, rows).write(&mut out);
            out.done().len()
        };
        let none = size(&[]);

        // A row's end is four bytes.
        assert_eq!(size(&[vec![0; 9]]), none + 4);
        assert_eq!(size(&[vec![1, 2, 3, 4, 5, 6, 7, 8, 9]]), none + 4 + 9);
        assert_eq!(size(&[vec![0, 0, 64, 64, 64, 0, 0, 0, 0]]), none + 4 + 4);
    }

    #[test]
    fn rows_written_read_back_and_bytes_that_are_none_do_not() {
        let rows = packed(9, &rows());
        let mut out = Writer::default();
        rows.write(&mut out);
        let bytes = out.done();
        let read = |bytes: &[u8], width| Rows::read_from(&mut Reader::new(bytes), width);

        assert_eq!(read(&bytes, 9), Some(rows));
        // A run past the row's end, a cover past the whole, a count of none, and a row cut short.
        let spoilt = |at: usize, with: u8| {
            let mut bytes = bytes.clone();
            let end = bytes.len() - 1;
            bytes[end - at] = with;
            bytes
        };
        // The last row is one run: its cover, then its count.
        assert_eq!(read(&spoilt(0, 10), 9), None, "a run past the row's end");
        assert_eq!(read(&spoilt(1, 65), 9), None, "a cover past the whole");
        assert_eq!(read(&spoilt(0, 0), 9), None, "a run of no cells");
        assert_eq!(read(&bytes[..bytes.len() - 1], 9), None, "cut short");
        assert_eq!(read(&bytes, 4), None, "rows of another width");
    }
}
