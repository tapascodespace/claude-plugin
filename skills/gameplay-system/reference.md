# Unity C# reference patterns

Ready-to-adapt implementations for the `gameplay-system` intents. Adjust names/values to the
scene; keep them event-driven. Target a current Unity LTS. These compile against the standard
modules (UnityEngine, UnityEngine.UI).

## `player-controller-3d` — CharacterController capsule

```csharp
using UnityEngine;

[RequireComponent(typeof(CharacterController))]
public class PlayerController3D : MonoBehaviour
{
    [SerializeField] float moveSpeed = 6f;
    [SerializeField] float jumpHeight = 1.2f;
    [SerializeField] float gravity = -20f;

    CharacterController cc;
    Vector3 velocity;

    void Awake() => cc = GetComponent<CharacterController>();

    void Update()
    {
        float x = Input.GetAxisRaw("Horizontal");
        float z = Input.GetAxisRaw("Vertical");
        Vector3 move = transform.right * x + transform.forward * z;
        cc.Move(move.normalized * moveSpeed * Time.deltaTime);

        if (cc.isGrounded && velocity.y < 0) velocity.y = -2f;
        if (cc.isGrounded && Input.GetButtonDown("Jump"))
            velocity.y = Mathf.Sqrt(jumpHeight * -2f * gravity);

        velocity.y += gravity * Time.deltaTime;
        cc.Move(velocity * Time.deltaTime);
    }
}
```

## `pickup` — trigger collectible

```csharp
using UnityEngine;

[RequireComponent(typeof(Collider))]
public class Pickup : MonoBehaviour
{
    [SerializeField] int value = 1;
    [SerializeField] AudioClip pickupSound;

    void Reset() => GetComponent<Collider>().isTrigger = true;

    void OnTriggerEnter(Collider other)
    {
        if (!other.CompareTag("Player")) return;
        GameEvents.RaiseScore(value);
        if (pickupSound) AudioSource.PlayClipAtPoint(pickupSound, transform.position);
        Destroy(gameObject);
    }
}
```

## Event bus — decouples systems

```csharp
using System;

public static class GameEvents
{
    public static event Action<int> ScoreChanged; // delta
    public static void RaiseScore(int delta) => ScoreChanged?.Invoke(delta);
}
```

## `score-ui` — HUD listening to events

```csharp
using UnityEngine;
using UnityEngine.UI;

public class ScoreUI : MonoBehaviour
{
    [SerializeField] Text label;     // or TMP_Text if TextMeshPro is used
    [SerializeField] int target = 0; // 0 = no target
    int score;

    void OnEnable()  => GameEvents.ScoreChanged += OnScore;
    void OnDisable() => GameEvents.ScoreChanged -= OnScore;

    void Start() => Render();

    void OnScore(int delta)
    {
        score += delta;
        Render();
        if (target > 0 && score >= target) GameManager.Instance?.Win();
    }

    void Render() => label.text = target > 0 ? $"Score: {score}/{target}" : $"Score: {score}";
}
```

## `game-manager` — win/lose + restart

```csharp
using UnityEngine;
using UnityEngine.SceneManagement;

public class GameManager : MonoBehaviour
{
    public static GameManager Instance { get; private set; }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
    }

    public void Win()  { Debug.Log("YOU WIN"); /* show UI, pause, etc. */ }
    public void Lose() { Debug.Log("GAME OVER"); }
    public void Restart() => SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
}
```

### Wiring notes (via engine MCP)
- Tag the player GameObject `Player` (pickups check this).
- Put a Canvas + Text in the scene, attach `ScoreUI`, assign `label`.
- One GameObject with `GameManager`. Set `ScoreUI.target` to the number of pickups for a
  collect-them-all win condition.
- Audio: assign generated `.mp3`/`.wav` clips (from `lumina-assets`) to `Pickup.pickupSound`.
