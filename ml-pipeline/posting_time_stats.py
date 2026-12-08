"""Hitung statistik jam tersibuk per kanal dan simpan ke `posting_time_stats`."""

SUPPORTED_CHANNELS = ("instagram", "threads", "whatsapp", "facebook")


def posting_time_stats(
    cur,
    run_id: str,
    data_days: int = 30,
    use_synthetic: bool = False,
) -> int:
    """Agregasi klik WhatsApp per jam (Asia/Jakarta) dan tandai 3 jam teratas per kanal."""
    if data_days <= 0:
        raise ValueError("data_days harus lebih besar dari 0")

    cur.execute(
        """
        WITH hourly_clicks AS (
            SELECT
                LOWER(TRIM(utm_source)) AS channel,
                EXTRACT(HOUR FROM (created_at AT TIME ZONE 'Asia/Jakarta'))::smallint AS hour,
                COUNT(*)::int AS clicks
            FROM events
            WHERE (%s OR is_synthetic = false)
              AND event_type = 'wa_click'
              AND LOWER(TRIM(utm_source)) IN %s
              AND created_at >= NOW() - (%s * INTERVAL '1 day')
            GROUP BY 1, 2
        ),
        ranked AS (
            SELECT
                channel,
                hour,
                clicks,
                ROW_NUMBER() OVER (
                    PARTITION BY channel
                    ORDER BY clicks DESC, hour ASC
                ) AS rank
            FROM hourly_clicks
        )
        INSERT INTO posting_time_stats (run_id, channel, hour, clicks, is_recommended)
        SELECT
            %s,
            channel,
            hour,
            clicks,
            (rank <= 3 AND clicks > 0)
        FROM ranked
        ON CONFLICT (run_id, channel, hour) DO UPDATE
        SET clicks = EXCLUDED.clicks,
            is_recommended = EXCLUDED.is_recommended;
        """,
        (use_synthetic, SUPPORTED_CHANNELS, data_days, run_id),
    )
    return cur.rowcount
