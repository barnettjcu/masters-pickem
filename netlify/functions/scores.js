exports.handler = async function(event, context) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  const API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!API_KEY) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "ANTHROPIC_API_KEY not set in Netlify environment variables" })
    };
  }

  const golfers = [
    "Scottie Scheffler","Rory McIlroy","Jon Rahm","Bryson DeChambeau",
    "Tommy Fleetwood","Xander Schauffele","Matt Fitzpatrick","Ludvig Åberg",
    "Min Woo Lee","Collin Morikawa","Chris Gotterup","Hideki Matsuyama",
    "Si Woo Kim","Jake Knapp","J.J. Spaun","Nicolai Højgaard","Viktor Hovland",
    "Sungjae Im","Tom Kim","Max Greyserman","Akshay Bhatia","Patrick Reed",
    "Justin Rose","Brooks Koepka","Adam Scott","Justin Thomas","Shane Lowry",
    "Sepp Straka","Ryan Gerard","Rasmus Højgaard","Cameron Smith",
    "Tyrrell Hatton","Keegan Bradley","Patrick Cantlay","Daniel Berger",
    "Casey Jarvis","Gary Woodland","Nick Taylor","Wyndham Clark","Jason Day",
    "Ryan Fox","Haotong Li","Sam Stevens","Ben Griffin","Kurt Kitayama",
    "Carlos Ortiz","Bernhard Langer","Adam Hadwin","Eric Cole",
    "Emiliano Grillo","Maverick McNealy","Byeong Hun An"
  ];

  const prompt = `Search the web RIGHT NOW for the live 2026 Masters Tournament leaderboard at Augusta National (tournament dates April 9-13, 2026).

Find the current finishing position for each of these golfers:
${golfers.join(", ")}

Rules:
- Search for "Masters 2026 leaderboard live scores" or "Masters Tournament 2026 current standings"
- Use the most current data available
- Tied players share the same position number (e.g. 3 players tied for 5th all get position 5)
- Missed cut = 75
- Not yet started or withdrew = 60
- Cannot find on leaderboard = 50

Also return the current round status (e.g. "Round 1 in progress", "After Round 2") and current time ET.

Respond with ONLY a valid JSON object in exactly this format, no markdown, no explanation:
{
  "round": "Round 1 in progress",
  "asOf": "2:45 PM ET Thursday",
  "scores": {
    "Scottie Scheffler": 4,
    "Rory McIlroy": 1,
    "Bryson DeChambeau": 22
  }
}`;

  try {
    // First call — ask Claude to search and get scores
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "interleaved-thinking-2025-05-14"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2000,
        tools: [{ type: "web_search_20250305", name: "web_search" }],
        messages: [{ role: "user", content: prompt }]
      })
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${err}`);
    }

    const data = await response.json();

    // Extract the text content block (last one, after any tool_use blocks)
    let text = "";
    for (const block of data.content) {
      if (block.type === "text") text = block.text;
    }

    // Strip any markdown code fences if present
    text = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

    // Parse JSON
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON object found in response: " + text.substring(0, 200));

    const result = JSON.parse(jsonMatch[0]);

    // Validate structure
    if (!result.scores || typeof result.scores !== "object") {
      throw new Error("Invalid response structure — missing scores object");
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        round: result.round || "In progress",
        asOf: result.asOf || new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
        scores: result.scores,
        golferCount: Object.keys(result.scores).length
      })
    };

  } catch (err) {
    console.error("Function error:", err.message);
    return {
      statusCode: 200, // Return 200 so client handles gracefully
      headers,
      body: JSON.stringify({
        error: err.message,
        round: "Error fetching scores",
        asOf: null,
        scores: {}
      })
    };
  }
};
