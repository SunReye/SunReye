//! The kept layers as bytes (ADR 37, #999), which the browser stores between sessions: counts and
//! hashes as little-endian `u64`, floats as their bits, so a layer reads back to the bit.

/// Bytes being written.
#[derive(Default)]
pub struct Writer(Vec<u8>);

impl Writer {
    pub fn u64(&mut self, value: u64) -> &mut Self {
        self.0.extend_from_slice(&value.to_le_bytes());
        self
    }

    pub fn u32(&mut self, value: u32) -> &mut Self {
        self.0.extend_from_slice(&value.to_le_bytes());
        self
    }

    pub fn count(&mut self, count: usize) -> &mut Self {
        self.u64(count as u64)
    }

    pub fn floats(&mut self, floats: &[f64]) -> &mut Self {
        self.count(floats.len());
        for float in floats {
            self.0.extend_from_slice(&float.to_bits().to_le_bytes());
        }
        self
    }

    pub fn bytes(&mut self, bytes: &[u8]) -> &mut Self {
        self.count(bytes.len());
        self.0.extend_from_slice(bytes);
        self
    }

    pub fn done(self) -> Vec<u8> {
        self.0
    }
}

/// Bytes being read; each read is none past their end.
pub struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    pub const fn new(bytes: &'a [u8]) -> Self {
        Self(bytes)
    }

    fn take(&mut self, count: usize) -> Option<&'a [u8]> {
        let (taken, rest) = self.0.split_at_checked(count)?;
        self.0 = rest;
        Some(taken)
    }

    pub fn u64(&mut self) -> Option<u64> {
        Some(u64::from_le_bytes(self.take(8)?.try_into().ok()?))
    }

    pub fn u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }

    pub fn count(&mut self) -> Option<usize> {
        usize::try_from(self.u64()?).ok()
    }

    pub fn floats(&mut self) -> Option<Vec<f64>> {
        let count = self.count()?;
        let taken = self.take(count.checked_mul(8)?)?;
        let (chunks, _) = taken.as_chunks::<8>();
        Some(
            chunks
                .iter()
                .map(|chunk| f64::from_bits(u64::from_le_bytes(*chunk)))
                .collect(),
        )
    }

    /// `N` floats, written as a slice of them.
    pub fn array<const N: usize>(&mut self) -> Option<[f64; N]> {
        self.floats()?.try_into().ok()
    }

    pub fn bytes(&mut self) -> Option<&'a [u8]> {
        let count = self.count()?;
        self.take(count)
    }

    /// Whether every byte was read.
    pub const fn ended(&self) -> bool {
        self.0.is_empty()
    }
}
