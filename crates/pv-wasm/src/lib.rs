//! WASM exports of the `scene` crate for the browser (ADRs 2, 30), and of the plant's results
//! as the `pv` crate answers them: an instant's and a year's (ADR 34, ADR 37).
//!
//! The host writes into a buffer from `reserve`, a call returns `ptr << 32 | len` of a reply,
//! framed as `engine` frames it, and the host hands every buffer back to `release`.

mod engine;

#[expect(
    unsafe_code,
    reason = "WASM exports need unmangled symbols and raw buffers"
)]
mod exports {
    use std::ptr::slice_from_raw_parts_mut;

    /// A zeroed buffer of `len` bytes for the host to write into.
    #[unsafe(no_mangle)]
    pub extern "C" fn reserve(len: usize) -> *mut u8 {
        Box::into_raw(vec![0_u8; len].into_boxed_slice()).cast()
    }

    /// Returns a buffer from `reserve` or a reply.
    ///
    /// # Safety
    /// `ptr` and `len` name one live buffer this module handed out, freed once.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn release(ptr: *mut u8, len: usize) {
        // SAFETY: the caller passes back a boxed slice this module leaked, exactly once.
        drop(unsafe { Box::from_raw(slice_from_raw_parts_mut(ptr, len)) });
    }

    /// A handle to a new engine with an empty scene (ADR 30); 0 if there is none to give.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_open() -> u32 {
        crate::engine::open()
    }

    /// The scene of engine `engine` as a document.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_save(engine: u32) -> u64 {
        leak_bytes(crate::engine::save(engine))
    }

    /// The occlusion bake's key of engine `engine`.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_bake_key(engine: u32) -> u64 {
        leak_bytes(crate::engine::bake_key(engine))
    }

    /// The modules and rack fields of engine `engine` that need a new place.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_unplaced(engine: u32) -> u64 {
        leak_bytes(crate::engine::unplaced(engine))
    }

    /// Declares the engine calls that take an input: each hands engine `engine` the bytes the
    /// host wrote and leaks the reply.
    macro_rules! engine_calls {
        ($($(#[$doc:meta])* $export:ident => $call:path;)*) => {
            $(
                $(#[$doc])*
                ///
                /// # Safety
                /// `input`/`input_len` name a live buffer from `reserve`.
                #[unsafe(no_mangle)]
                pub unsafe extern "C" fn $export(engine: u32, input: *const u8, input_len: usize) -> u64 {
                    // SAFETY: the caller guarantees the buffer, written through `reserve`.
                    let input = unsafe { std::slice::from_raw_parts(input, input_len) };
                    leak_bytes($call(engine, input))
                }
            )*
        };
    }

    engine_calls! {
        /// Replaces the scene of engine `engine` with a document's.
        engine_load => crate::engine::load;
        /// Runs one operation on engine `engine`.
        engine_apply => crate::engine::apply;
        /// The meshes and values of the ids given, on engine `engine`.
        engine_read => crate::engine::read;
        /// The smallest rectangle around the points of the ids given, on engine `engine`.
        engine_rectangle => crate::engine::rectangle;
        /// The roof of a face no module may lie on, on engine `engine`.
        engine_kept_free => crate::engine::kept_free;
        /// Where a tap in Lay row would lay its module, on engine `engine`.
        engine_landing => crate::engine::landing;
        engine_fit => crate::engine::fit;
        /// Hands engine `engine` the profile limits of the inverters without a type.
        engine_hand => crate::engine::hand;
        /// How many MPPT inputs an inverter has, on engine `engine`.
        engine_inputs => crate::engine::inputs;
        /// The plant's electrical results at an instant on engine `engine`, during a drag too.
        engine_results => crate::engine::results;
        /// Where the sun stands at an instant over a place; reads no scene (#1003).
        engine_sun => crate::engine::sun;
        /// The plant's year's run on engine `engine`, during a drag too.
        engine_year => crate::engine::year;
        /// The plant's year's run over some of its months on engine `engine` (#999).
        engine_year_part => crate::engine::year_part;
        /// The year a year's parts make together on engine `engine` (#999).
        engine_year_merge => crate::engine::year_merge;
        /// One share of the shading table of engine `engine`'s scene (#1009).
        engine_trace_part => crate::engine::trace_part;
        /// The shading table and units' years engine `engine` keeps (#999).
        engine_kept => crate::engine::kept;
        /// Hands engine `engine` a table and years another engine kept on its scene (#999).
        engine_keep => crate::engine::keep;
        /// Every roof face's irradiance map on engine `engine`, during a drag too.
        engine_maps => crate::engine::maps;
        /// What the scene closes of the sky seen from a module or face on engine `engine`.
        engine_silhouette => crate::engine::silhouette;
        /// Hands engine `engine` the buildings around the plant.
        engine_surround => crate::engine::surround;
        /// Begins a drag of an operation on engine `engine`.
        engine_begin => crate::engine::begin;
        /// Shows the drag of engine `engine` with new arguments.
        engine_preview => crate::engine::preview;
        /// What a ray strikes first on engine `engine`, during a drag too.
        engine_pick => crate::engine::pick;
        /// The points and edges within reach of a place on engine `engine`, during a drag too.
        engine_nearby => crate::engine::nearby;
    }

    /// Ends the drag of engine `engine` as one undo step.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_commit(engine: u32) -> u64 {
        leak_bytes(crate::engine::commit(engine))
    }

    /// Ends the drag of engine `engine` with the scene as before it.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_cancel(engine: u32) -> u64 {
        leak_bytes(crate::engine::cancel(engine))
    }

    /// Takes back the last step of engine `engine`.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_undo(engine: u32) -> u64 {
        leak_bytes(crate::engine::undo(engine))
    }

    /// Gives the last step taken back of engine `engine` again.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_redo(engine: u32) -> u64 {
        leak_bytes(crate::engine::redo(engine))
    }

    /// Every element of the scene of engine `engine`, during a drag too.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_elements(engine: u32) -> u64 {
        leak_bytes(crate::engine::elements(engine))
    }

    /// Every flow line of the scene of engine `engine`, during a drag too.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_lines(engine: u32) -> u64 {
        leak_bytes(crate::engine::lines(engine))
    }

    /// Where the plant's strings of engine `engine` are over a limit, during a drag too.
    #[unsafe(no_mangle)]
    pub extern "C" fn engine_check(engine: u32) -> u64 {
        leak_bytes(crate::engine::check(engine))
    }

    /// Hands a reply to the host as `ptr << 32 | len`; the host releases it.
    fn leak_bytes(reply: Vec<u8>) -> u64 {
        let bytes = reply.into_boxed_slice();
        let len = u64::try_from(bytes.len()).unwrap_or(0);
        let ptr = u64::try_from(Box::into_raw(bytes).cast::<u8>().addr()).unwrap_or(0);
        ptr << 32 | len
    }
}
