//! The rounded location's typical year (ADR 17, ADR 37): made once from the archive's last twenty
//! whole years, at half hours, and kept per location.

use std::time::UNIX_EPOCH;

use super::{Made, TypicalYears};
use crate::bus::Bus;
use crate::location::Location;
use crate::storage::Storage;
use crate::weather::fake::FakeArchive;

const BERLIN: Location = Location {
    latitude: 52.516_3,
    longitude: 13.377_7,
};

fn years(dir: &tempfile::TempDir) -> (Storage, TypicalYears) {
    let storage = Storage::open(
        &dir.path().join("core.sqlite"),
        UNIX_EPOCH,
        "UTC",
        &Bus::default(),
    )
    .unwrap();
    let years = TypicalYears::open(storage.database());
    (storage, years)
}

#[tokio::test]
async fn twenty_whole_years_make_the_rounded_locations_typical_year_at_half_hours() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());
    let archive = archive.with_years(2006..=2025);

    assert_eq!(years.made(BERLIN).await.unwrap(), Made::Pending);
    years.make(&archive, BERLIN, 2026).await.unwrap();

    let Made::Year(year) = years.made(BERLIN).await.unwrap() else {
        panic!("no typical year");
    };
    assert_eq!((year.latitude, year.longitude), (52.52, 13.38));
    // 2001 at half hours, each stamped at its middle.
    assert_eq!((year.weather.start, year.weather.step), (978_308_100, 1800));
    assert_eq!(year.weather.ghi.len(), 365 * 48);
    assert_eq!(year.weather.temperature.len(), 365 * 48);
    assert!(
        year.sources
            .iter()
            .all(|source| (2006..=2025).contains(source))
    );
    assert_eq!(
        years
            .made(Location {
                latitude: 52.52,
                longitude: 13.38
            })
            .await
            .unwrap(),
        Made::Year(year)
    );
}

#[tokio::test]
async fn a_year_kept_at_quarter_hours_is_made_again_at_half_hours() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let quarters = serde_json::json!({
        "latitude": 52.52, "longitude": 13.38, "sources": [2006],
        "weather": {"start": 978_307_650, "step": 900, "ghi": [0.0], "dni": [0.0], "dhi": [0.0],
            "temperature": [0.0], "wind": [null]}
    });
    years
        .database
        .run(move |db| {
            db.execute(
                "INSERT INTO typical_year (latitude, longitude, year) VALUES (52.52, 13.38, ?1)",
                [quarters.to_string()],
            )
        })
        .await
        .unwrap();

    assert_eq!(years.made(BERLIN).await.unwrap(), Made::Pending);
    let (archive, _calls) = FakeArchive::new(Vec::new());
    years
        .make(&archive.with_years(2006..=2025), BERLIN, 2026)
        .await
        .unwrap();

    let Made::Year(year) = years.made(BERLIN).await.unwrap() else {
        panic!("no typical year");
    };
    assert_eq!(year.weather.step, 1800);
}

#[tokio::test]
async fn a_typical_year_is_made_once_per_location_and_kept() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());
    years
        .make(&archive.with_years(2006..=2025), BERLIN, 2026)
        .await
        .unwrap();

    // An archive that refuses every year: nothing is asked of it.
    let (refusing, _calls) = FakeArchive::new(Vec::new());
    let refusing = refusing.failing(&[true; 20]);
    years.make(&refusing, BERLIN, 2026).await.unwrap();

    let (_, again) = self::years(&dir);
    assert!(matches!(again.made(BERLIN).await.unwrap(), Made::Year(_)));
}

#[tokio::test]
async fn an_archive_without_twenty_whole_years_says_how_many_it_has() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());

    years
        .make(&archive.with_years(2010..=2025), BERLIN, 2026)
        .await
        .unwrap();

    assert_eq!(years.made(BERLIN).await.unwrap(), Made::Short(16));
}

#[tokio::test]
async fn a_refused_year_is_asked_again_and_a_year_refused_three_times_is_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());
    let refusing = archive
        .with_years(2006..=2025)
        .failing(&[false, true, true, true]);

    assert!(years.make(&refusing, BERLIN, 2026).await.is_err());
    assert_eq!(years.made(BERLIN).await.unwrap(), Made::Pending);

    // Open-Meteo's archive leaves about one year in four unanswered (2026-12-02).
    let (archive, _calls) = FakeArchive::new(Vec::new());
    let flaky = archive
        .with_years(2006..=2025)
        .failing(&[true, false, true, true, false]);
    years.make(&flaky, BERLIN, 2026).await.unwrap();
    assert!(matches!(years.made(BERLIN).await.unwrap(), Made::Year(_)));
}

#[tokio::test(start_paused = true)]
async fn the_task_makes_the_locations_year_once_set_and_retries_a_refused_fetch() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());
    let archive = archive.with_years(2006..=2025).failing(&[true]);
    let (set, location) = tokio::sync::watch::channel(None);
    // 2026-06-01 UTC.
    let now = || UNIX_EPOCH + std::time::Duration::from_hours(494_520);
    let task = tokio::spawn({
        let years = years.clone();
        async move { years.run(archive, location, now).await }
    });

    set.send_replace(Some(BERLIN));
    while years.made(BERLIN).await.unwrap() == Made::Pending {
        tokio::time::sleep(std::time::Duration::from_secs(10)).await;
    }

    assert!(matches!(years.made(BERLIN).await.unwrap(), Made::Year(_)));
    drop(set);
    task.await.unwrap();
}

#[tokio::test]
async fn a_year_the_archive_has_not_settled_is_passed_over_for_an_older_one() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, years) = years(&dir);
    let (archive, _calls) = FakeArchive::new(Vec::new());

    // Early January: 2025 is not whole yet.
    years
        .make(&archive.with_years(2001..=2024), BERLIN, 2026)
        .await
        .unwrap();

    let Made::Year(year) = years.made(BERLIN).await.unwrap() else {
        panic!("no typical year");
    };
    assert!(
        year.sources
            .iter()
            .all(|source| (2005..=2024).contains(source))
    );
}
