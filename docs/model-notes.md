## Qwen adaptation case study

The documented Belarus-focused workflow used **Qwen2.5-7B-Instruct**, supervised fine-tuning, and **4-bit QLoRA** with Transformers, PEFT, TRL and bitsandbytes. The training task was to explain local material in plain language, ask clarifying questions, and answer from supplied documents.

- **Data preparation.** Normalize source text, record provenance, remove duplicate examples, and build source-grounded question/answer pairs. Keep each source document and its revisions together when splitting data.
- **Evaluation.** Compare the base model and adapter on the same held-out documents with matched prompts and decoding settings. Review source fidelity, local context, readability, and behavior when the evidence is incomplete.
- **Serving.** The web app can connect to a separately hosted base model and LoRA adapter through vLLM. The repository does not ship an adapter checkpoint or report a numeric quality improvement.
