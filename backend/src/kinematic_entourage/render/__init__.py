"""The Render stage (ADR 0140): each perceptant's posed mannequin sent to an image model, which paints a
realistic person in the same pose seen from directly above, cut out here and drawn in the mannequin's place.

prompt.py     the instruction, from the type, the aid, the pose's measurements and the style line
providers.py  the image model adapters (Gemini; mock for offline work)
chroma.py     the chroma-green key, despill, soft edge and registration onto the reference's square
cache.py      renders on disk, keyed by everything that shapes them
keys.py       the API key: the panel's (memory) > the environment > .env
api.py        the endpoints, mounted by server.py
"""
