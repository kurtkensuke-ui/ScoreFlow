"""Keep an interpreter per process and constrain text-detector upsampling."""

import os

from onnxruntime import get_available_providers
from rapidocr import RapidOCR
from score_reader import Interpreter
from sheet_music_recognition.ocr import LocalOcr


class TextReader(LocalOcr):
    def __init__(self, threads: int, cuda: bool):
        if cuda and "CUDAExecutionProvider" not in get_available_providers():
            raise RuntimeError("OCR_DEVICE=cuda requires ONNX Runtime CUDA provider")
        self.engine = RapidOCR(
            params={
                "EngineConfig.onnxruntime.use_cuda": cuda,
                "EngineConfig.onnxruntime.intra_op_num_threads": threads,
                "Det.limit_type": "max",
                "Det.limit_side_len": 1344,
            }
        )


def load():
    threads = int(os.getenv("MODEL_THREADS", "2"))
    reader = Interpreter(threads=threads)
    if os.getenv("OCR_DEVICE", "cpu") != "standard":
        reader.ocr = TextReader(threads, os.getenv("OCR_DEVICE") == "cuda")
    return reader
