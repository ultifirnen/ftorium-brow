use std::path::Path;

pub(crate) fn read_lines(path: &Path) -> Result<Vec<String>, String> {
    match std::fs::read_to_string(path) {
        Ok(text) => Ok(text.lines().map(String::from).collect()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}

pub(crate) fn without_visit(
    path: &Path,
    time: u64,
    url: &str,
    title: &str,
) -> Result<Option<Vec<String>>, String> {
    let mut lines = read_lines(path)?;
    let Some(index) = lines.iter().rposition(|line| {
        let mut parts = line.splitn(3, '\t');
        parts.next().and_then(|s| s.parse::<u64>().ok()) == Some(time)
            && parts.next() == Some(url)
            && parts.next().unwrap_or_default() == title
    }) else {
        return Ok(None);
    };
    lines.remove(index);
    Ok(Some(lines))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn removes_one_matching_visit_only() {
        let path = std::env::temp_dir().join(format!("ftorium-visits-{}", std::process::id()));
        let mut file = fs::File::create_new(&path).unwrap();
        use std::io::Write;
        file.write_all(b"1\ta\tA\n2\ta\tA\n2\ta\tA\n2\tb\tA\n2\ta\tB\n")
            .unwrap();
        let kept = without_visit(&path, 2, "a", "A").unwrap().unwrap();
        assert_eq!(kept, ["1\ta\tA", "2\ta\tA", "2\tb\tA", "2\ta\tB"]);
        assert!(without_visit(&path, 3, "a", "A").unwrap().is_none());
        fs::remove_file(&path).unwrap();
        assert!(read_lines(&path).unwrap().is_empty());
    }

    #[test]
    fn read_failure_stops_removal() {
        assert!(without_visit(&std::env::temp_dir(), 1, "a", "A").is_err());
    }
}
